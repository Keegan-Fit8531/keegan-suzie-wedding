#!/usr/bin/env node
// Local preview of the wedding site with the Planner tab working, to try a change before it goes live.
//
//   node tools/preview.mjs            your real guest list, read from the live site (never changed)
//   node tools/preview.mjs --sample   made-up guests, PIN 1234, no connection needed
//   --port 8787                       pick another port
//   --lan                             also reachable from your phone on the same Wi-Fi
//
// Planner changes are kept in .preview/planner.json on this computer (delete it to start again). Paydays running
// locally (npm run dev) can connect to this preview the same way it will connect to the live site.

import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, renameSync, statSync, existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBackend, RpcError } from './preview/backend.mjs';
import { sampleDashboard } from './preview/sample.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LIVE_URL = 'https://fwtkgtokyurntzzsqgwc.supabase.co';
const LIVE_KEY = 'sb_publishable_HZ9IEPcCW_2MjD-i5dVILA_1r-_w5FX';
const SAMPLE_PIN = '1234';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};
const sample = flag('sample');
const port = Number(option('port', 8787));
const lan = flag('lan');
const dataFile = join(ROOT, '.preview', sample ? 'planner-sample.json' : 'planner.json');

// --- Planner data, kept in one file ---------------------------------------------------------------------------
const load = () => {
  try { return JSON.parse(readFileSync(dataFile, 'utf8')); } catch { return null; }
};
const save = (db) => {
  mkdirSync(dirname(dataFile), { recursive: true });
  writeFileSync(`${dataFile}.tmp`, JSON.stringify(db, null, 1));
  renameSync(`${dataFile}.tmp`, dataFile);
};

// The live site checks the PIN; the preview trusts a PIN once the live site has accepted it in this run.
const hash = (pin) => createHash('sha256').update(String(pin)).digest('hex');
const acceptedPins = new Set();
const checkPin = (pin) => (sample ? pin === SAMPLE_PIN : acceptedPins.has(hash(pin)));
const backend = createBackend({ load, save, checkPin });

// --- Guest list ------------------------------------------------------------------------------------------------
async function hostDashboard(body) {
  if (sample) {
    if (body?.p_pin !== SAMPLE_PIN) throw new RpcError('Incorrect PIN');
    return sampleDashboard();
  }
  let response;
  try {
    response = await fetch(`${LIVE_URL}/rest/v1/rpc/host_dashboard`, {
      method: 'POST',
      headers: { apikey: LIVE_KEY, Authorization: `Bearer ${LIVE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_pin: body?.p_pin ?? '' }),
    });
  } catch {
    throw new RpcError('Couldn’t reach the live guest list. Check your connection, or run the preview with --sample.', { status: 502 });
  }
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) throw new RpcError(reply.message || 'The live site refused the request.', { status: response.status });
  acceptedPins.add(hash(body.p_pin));
  return reply;
}

// --- HTTP --------------------------------------------------------------------------------------------------------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf', '.mp4': 'video/mp4',
};
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info, prefer, content-profile, accept-profile',
  'Access-Control-Allow-Private-Network': 'true',
};

function send(res, status, body, headers = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'Cache-Control': 'no-store', ...CORS, ...headers });
  res.end(text);
}
const sendError = (res, error) => {
  const status = error instanceof RpcError ? error.status : 500;
  if (!(error instanceof RpcError)) console.error(error);
  send(res, status, { code: 'P0001', message: error.message || 'Something went wrong.', hint: error.hint ?? null, details: null },
    { 'Content-Type': 'application/json' });
};

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2_000_000) throw new RpcError('That request is too big.', { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new RpcError('That request isn’t valid JSON.'); }
}

async function handleRpc(req, res, name) {
  const body = await readJson(req);
  if (name === 'host_dashboard') return send(res, 200, await hostDashboard(body), { 'Content-Type': 'application/json' });
  if (backend.has(name)) return send(res, 200, backend.call(name, body), { 'Content-Type': 'application/json' });
  if (name.startsWith('host_')) {
    throw new RpcError('The local preview doesn’t change your guest list. Make guest changes on the live dashboard.', { status: 403 });
  }
  return send(res, 404, { code: 'PGRST202', message: `The preview has no function called ${name}.`, hint: null, details: null },
    { 'Content-Type': 'application/json' });
}

const PREVIEW_FLAG = (origin) => `<script>window.WEDDING_PREVIEW=${JSON.stringify({
  api: origin, mode: sample ? 'sample' : 'live', file: `.preview/${sample ? 'planner-sample.json' : 'planner.json'}`,
  samplePin: sample ? SAMPLE_PIN : undefined,
})};</script>`;

function serveFile(req, res, url) {
  let path = decodeURIComponent(url.pathname);
  if (path.split('/').some((part) => part.startsWith('.') && part.length > 1)) return send(res, 404, 'Not found');
  let file = resolve(ROOT, `.${path}`);
  if (file !== ROOT && !file.startsWith(ROOT + sep)) return send(res, 404, 'Not found');
  const isDir = (f) => existsSync(f) && statSync(f).isDirectory();
  if (isDir(file)) file = join(file, 'index.html');
  else if (!existsSync(file) && existsSync(`${file}.html`)) file = `${file}.html`;
  if (!existsSync(file)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
  let body = readFileSync(file);
  const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
  if (file === join(ROOT, 'host.html')) {
    const origin = `http://${req.headers.host || `localhost:${port}`}`;
    body = body.toString('utf8').replace('</head>', `  ${PREVIEW_FLAG(origin)}\n</head>`);
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://preview.local');
    if (req.method === 'OPTIONS') return send(res, 204, '');
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z0-9_]+)$/);
    if (rpc) {
      if (req.method !== 'POST') return send(res, 405, 'Use POST');
      return await handleRpc(req, res, rpc[1]);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Not allowed');
    return serveFile(req, res, url);
  } catch (error) {
    return sendError(res, error);
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') console.error(`Port ${port} is busy. Try: node tools/preview.mjs --port ${port + 1}`);
  else console.error(error);
  process.exit(1);
});

server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  const lines = [
    '',
    `  Wedding site preview: http://localhost:${port}/`,
    `  Host dashboard:       http://localhost:${port}/host.html`,
    sample ? `  Made-up guests. PIN: ${SAMPLE_PIN}` : '  Guest list: read from the live site with your PIN (never changed here).',
    `  Planner data:         ${dataFile.replace(ROOT + sep, '')} (on this computer only)`,
  ];
  if (lan) {
    const ips = Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
    for (const ip of ips) lines.push(`  On your phone:        http://${ip}:${port}/host.html`);
  }
  lines.push('', '  Stop with Ctrl+C.', '');
  console.log(lines.join('\n'));
});
