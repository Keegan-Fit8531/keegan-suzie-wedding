// A stand-in for the planner's Supabase functions (supabase/planner.sql), so the Planner tab can be tried on
// this computer before anything goes live. Same function names, arguments, replies and errors; the data is
// kept in one JSON file by tools/preview.mjs. Keep the two in step: a change to one is a change to both.

import { randomUUID } from 'node:crypto';

export class RpcError extends Error {
  constructor(message, { hint = null, status = 400 } = {}) {
    super(message);
    this.hint = hint;
    this.status = status;
  }
}

/** Like Postgres' jsonb_strip_nulls: drops object keys whose value is null, at any depth (array elements stay). */
export function stripNulls(value) {
  if (Array.isArray(value)) return value.map(stripNulls);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, stripNulls(v)]));
  }
  return value;
}

const ITEM_KINDS = new Set(['task', 'supplier', 'item', 'zone', 'table', 'event', 'job', 'person', 'link', 'note']);
const ITEM_ID = /^[A-Za-z0-9_-]{4,40}$/;
const COST_ID = /^[A-Za-z0-9_-]{1,40}$/;
const SETTING_KEY = /^[a-z_]{1,40}$/;
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const sizeOf = (v) => JSON.stringify(v ?? null).length;
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * load(): the saved data or null. save(data): keep it. checkPin(pin): whether the host PIN is right.
 */
export function createBackend({ load, save, checkPin }) {
  const db = { items: {}, costs: {}, settings: {}, secrets: {}, ...(load() || {}) };
  let last = 0;
  // Every change gets its own, later time (Postgres has microseconds; here each gets its own millisecond), so the
  // "changed since you opened it" check and Paydays' acks compare exactly as they do there.
  const stamp = () => {
    last = Math.max(Date.now(), last + 1);
    return new Date(last).toISOString();
  };

  const assertPin = (pin) => {
    if (!pin || !checkPin(pin)) throw new RpcError('Incorrect PIN');
  };
  const assertKey = (key) => {
    if (!key || String(key).length < 32 || key !== db.secrets.paydays_key) {
      throw new RpcError('This wedding planner connection is no longer valid. Connect again from the wedding planner.');
    }
  };
  const itemJson = (i) => ({
    id: i.id, kind: i.kind, data: i.data, created_at: i.created_at, updated_at: i.updated_at, deleted_at: i.deleted_at ?? null,
  });
  const costJson = (c) => ({
    id: c.id, data: c.data ?? null, pending: c.pending ?? null, pending_at: c.pending_at ?? null,
    extra: c.extra ?? {}, sort_order: c.sort_order ?? 0, updated_at: c.updated_at,
  });
  const orderedCosts = () => Object.values(db.costs).sort((a, b) => (a.sort_order - b.sort_order) || (a.id < b.id ? -1 : 1));
  const publicSettings = () => Object.fromEntries(Object.entries(db.settings).filter(([k]) => k !== 'paydays').map(([k, s]) => [k, s.value]));

  const fns = {
    host_planner({ p_pin }) {
      assertPin(p_pin);
      const cutoff = Date.now() - 60 * 86400000;
      for (const i of Object.values(db.items)) if (i.deleted_at && Date.parse(i.deleted_at) < cutoff) delete db.items[i.id];
      const meta = db.secrets.paydays_key_meta ? JSON.parse(db.secrets.paydays_key_meta) : null;
      return {
        items: Object.values(db.items).filter((i) => !i.deleted_at)
          .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1))
          .map(itemJson),
        costs: orderedCosts().map(costJson),
        settings: publicSettings(),
        paydays: {
          ...(db.settings.paydays?.value || {}),
          has_key: Boolean(db.secrets.paydays_key),
          key_created_at: meta?.created_at ?? null,
        },
        server_time: new Date().toISOString(),
      };
    },

    host_planner_save({ p_pin, p_item }) {
      assertPin(p_pin);
      const id = p_item?.id;
      const kind = p_item?.kind;
      const data = p_item?.data ?? {};
      const base = p_item?.base || null;
      if (!id || !kind) throw new RpcError('Missing the item’s id or kind.');
      if (!isObject(data)) throw new RpcError('The item’s details must be an object.');
      if (!ITEM_ID.test(id) || !ITEM_KINDS.has(kind)) throw new RpcError('That item can’t be saved.');
      const row = db.items[id];
      if (row) {
        if (row.kind !== kind) throw new RpcError('That item is a different kind.');
        if (base && Date.parse(row.updated_at) !== Date.parse(base)) {
          throw new RpcError('This was changed on another device while you were editing it.', { hint: 'conflict' });
        }
        const next = stripNulls(p_item.replace ? data : { ...row.data, ...data });
        if (sizeOf(next) > 16000) throw new RpcError('That’s too much to save in one item.');
        Object.assign(row, { data: next, updated_at: stamp(), deleted_at: null });
        return itemJson(row);
      }
      if (Object.keys(db.items).length >= 5000) throw new RpcError('The planner is full (5,000 items). Delete some old ones first.');
      const at = stamp();
      db.items[id] = { id, kind, data: stripNulls(data), created_at: at, updated_at: at, deleted_at: null };
      return itemJson(db.items[id]);
    },

    host_planner_add_many({ p_pin, p_items }) {
      assertPin(p_pin);
      if (!Array.isArray(p_items) || p_items.length > 200) throw new RpcError('Send up to 200 items at a time.');
      if (Object.keys(db.items).length + p_items.length > 5000) throw new RpcError('The planner is full (5,000 items). Delete some old ones first.');
      const out = [];
      for (const item of p_items) {
        if (!item?.id || db.items[item.id]) continue;
        if (!ITEM_ID.test(item.id) || !ITEM_KINDS.has(item.kind)) throw new RpcError('That item can’t be saved.');
        const at = stamp();
        db.items[item.id] = { id: item.id, kind: item.kind, data: stripNulls(item.data ?? {}), created_at: at, updated_at: at, deleted_at: null };
        out.push(itemJson(db.items[item.id]));
      }
      return out;
    },

    host_planner_delete({ p_pin, p_id, p_restore = false }) {
      assertPin(p_pin);
      const row = db.items[p_id];
      if (!row) throw new RpcError('That item no longer exists.');
      const at = stamp();
      Object.assign(row, { deleted_at: p_restore ? null : at, updated_at: at });
      return itemJson(row);
    },

    host_planner_seat({ p_pin, p_guest_ids, p_table_id = null }) {
      assertPin(p_pin);
      if (!Array.isArray(p_guest_ids) || p_guest_ids.length > 100) throw new RpcError('Choose up to 100 guests at a time.');
      const ids = [...new Set(p_guest_ids.map(String))];
      const target = p_table_id ? db.items[p_table_id] : null;
      if (p_table_id && (!target || target.kind !== 'table' || target.deleted_at)) throw new RpcError('That table no longer exists.');
      const changed = [];
      for (const t of Object.values(db.items)) {
        if (t.kind !== 'table' || t.id === p_table_id) continue;
        const guests = t.data.guests || [];
        if (!guests.some((g) => ids.includes(g))) continue;
        t.data = { ...t.data, guests: guests.filter((g) => !ids.includes(g)) };
        t.updated_at = stamp();
        changed.push(t);
      }
      if (target) {
        const guests = target.data.guests || [];
        target.data = { ...target.data, guests: [...guests, ...ids.filter((g) => !guests.includes(g))] };
        target.updated_at = stamp();
        changed.push(target);
      }
      return changed.map(itemJson);
    },

    host_planner_setting_save({ p_pin, p_key, p_value }) {
      assertPin(p_pin);
      if (!p_key || p_key === 'paydays' || !SETTING_KEY.test(p_key)) throw new RpcError('That setting can’t be changed here.');
      if (p_value == null) delete db.settings[p_key];
      else db.settings[p_key] = { value: p_value, updated_at: stamp() };
      return publicSettings();
    },

    host_planner_cost_save({ p_pin, p_id, p_fields, p_extra = null }) {
      assertPin(p_pin);
      const fields = p_fields ?? {};
      if (!isObject(fields)) throw new RpcError('The cost’s details must be an object.');
      if (!COST_ID.test(String(p_id || ''))) throw new RpcError('That cost can’t be saved.');
      let row = db.costs[p_id];
      if (!row) {
        if (!('name' in fields && 'amount' in fields)) throw new RpcError('A new cost needs a name and an amount.');
        if (Object.keys(db.costs).length >= 500) throw new RpcError('That’s 500 costs: delete some first.');
        const at = stamp();
        const order = Math.max(-1, ...Object.values(db.costs).map((c) => c.sort_order)) + 1;
        row = { id: p_id, data: null, pending: { op: 'add', fields }, pending_at: at, extra: stripNulls(p_extra ?? {}), sort_order: order, updated_at: at };
        db.costs[p_id] = row;
        return costJson(row);
      }
      if (Object.keys(fields).length) {
        const keep = row.pending && row.pending.op !== 'delete' ? row.pending.fields || {} : {};
        const at = stamp();
        Object.assign(row, { pending: { op: row.data == null ? 'add' : 'edit', fields: { ...keep, ...fields } }, pending_at: at, updated_at: at });
      }
      if (p_extra != null) Object.assign(row, { extra: stripNulls(p_extra), updated_at: stamp() });
      return costJson(row);
    },

    host_planner_cost_delete({ p_pin, p_id, p_undo = false }) {
      assertPin(p_pin);
      const row = db.costs[p_id];
      if (!row) throw new RpcError('That cost no longer exists.');
      if (row.data == null) {
        delete db.costs[p_id];
        return { id: p_id, removed: true };
      }
      const at = stamp();
      Object.assign(row, p_undo
        ? { pending: null, pending_at: null, updated_at: at }
        : { pending: { op: 'delete', fields: {} }, pending_at: at, updated_at: at });
      return costJson(row);
    },

    host_planner_paydays_key({ p_pin, p_new = false }) {
      assertPin(p_pin);
      if (!db.secrets.paydays_key || p_new) {
        db.secrets.paydays_key = (randomUUID() + randomUUID()).replace(/-/g, '');
        db.secrets.paydays_key_meta = JSON.stringify({ created_at: new Date().toISOString() });
      }
      return { key: db.secrets.paydays_key };
    },

    paydays_wedding_pull({ p_key }) {
      assertKey(p_key);
      const ops = Object.values(db.costs).filter((c) => c.pending)
        .sort((a, b) => (a.pending_at < b.pending_at ? -1 : a.pending_at > b.pending_at ? 1 : a.id < b.id ? -1 : 1))
        .map((c) => ({ id: c.id, op: c.pending.op, fields: c.pending.fields || {}, at: c.pending_at }));
      return { ops, server_time: new Date().toISOString() };
    },

    paydays_wedding_push({ p_key, p_payload }) {
      assertKey(p_key);
      const costs = p_payload?.costs ?? [];
      const acks = p_payload?.acks ?? [];
      if (!Array.isArray(costs) || costs.length > 500) throw new RpcError('Send up to 500 costs.');
      if (!Array.isArray(acks)) throw new RpcError('acks must be a list.');
      if (costs.some((c) => !isObject(c) || !COST_ID.test(String(c.id || '')))) throw new RpcError('Every cost needs an id.');
      // 1. The changes Paydays applied are done (unless they were changed again since it pulled them).
      for (const a of acks) {
        const row = db.costs[a?.id];
        if (row && row.pending_at && Date.parse(row.pending_at) === Date.parse(a.at)) {
          Object.assign(row, { pending: null, pending_at: null, updated_at: stamp() });
        }
      }
      // 2. Paydays' copy of each cost, in its order.
      costs.forEach((c, n) => {
        const { id, ...data } = c;
        const row = db.costs[id];
        if (!row) db.costs[id] = { id, data, pending: null, pending_at: null, extra: {}, sort_order: n, updated_at: stamp() };
        else if (!same(row.data, data) || row.sort_order !== n) Object.assign(row, { data, sort_order: n, updated_at: stamp() });
      });
      // 3. Gone from Paydays: deleted there (or by a delete it just applied).
      const ids = new Set(costs.map((c) => c.id));
      for (const row of Object.values(db.costs)) if (row.data != null && !row.pending && !ids.has(row.id)) delete db.costs[row.id];
      db.settings.paydays = {
        value: {
          goal: p_payload?.goal ?? {},
          people: p_payload?.people ?? [],
          categories: p_payload?.categories ?? [],
          synced_at: new Date().toISOString(),
        },
        updated_at: stamp(),
      };
      return { synced_at: db.settings.paydays.value.synced_at, waiting: Object.values(db.costs).filter((c) => c.pending).length };
    },
  };

  return {
    has: (name) => Object.prototype.hasOwnProperty.call(fns, name),
    call(name, args) {
      const out = fns[name](args || {});
      save(db);
      return out;
    },
  };
}
