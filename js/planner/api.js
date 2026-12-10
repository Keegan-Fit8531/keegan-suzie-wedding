// Talks to the planner's Supabase functions (supabase/planner.sql). In the local preview (tools/preview.mjs)
// window.WEDDING_PREVIEW points the same calls at the preview server instead, so nothing live is touched.

const SUPABASE_URL = 'https://fwtkgtokyurntzzsqgwc.supabase.co';
const SUPABASE_KEY = 'sb_publishable_HZ9IEPcCW_2MjD-i5dVILA_1r-_w5FX';

export const preview = window.WEDDING_PREVIEW || null;
export const API_URL = preview?.api || SUPABASE_URL;
export const API_KEY = SUPABASE_KEY;

export class ApiError extends Error {
  constructor(message, { hint = null, code = null, status = 0 } = {}) {
    super(message);
    this.hint = hint;
    this.code = code;
    this.status = status;
  }
}

export async function rpc(name, params = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: API_KEY, Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    throw new ApiError('Couldn’t reach the server. Check your connection and try again.', { code: 'offline' });
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(body.message || body.error || 'Something went wrong. Please try again.', {
      hint: body.hint ?? null, code: body.code ?? null, status: response.status,
    });
  }
  return body;
}

/** The planner's functions aren't on the server yet (supabase/planner.sql hasn't been applied). */
export const isNotSetUp = (error) => error?.code === 'PGRST202' || /could not find the function/i.test(error?.message || '');
export const isConflict = (error) => error?.hint === 'conflict';
export const isWrongPin = (error) => /incorrect pin/i.test(error?.message || '');
