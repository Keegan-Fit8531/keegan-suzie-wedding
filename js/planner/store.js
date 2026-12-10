// The planner's data, as the server last sent it, and every change to it. Views read `state` and call these
// functions; each change goes to the server first and is shown once the server has it (ticks are shown at once
// and put back if saving fails).

import { rpc, isNotSetUp, isWrongPin } from './api.js';
import { newId } from './util.js';

export const state = {
  pin: '',
  dashboard: null,
  status: 'idle', // idle | loading | ready | missing (functions not on the server yet) | nopin (its PIN copy isn't set) | error
  error: '',
  items: new Map(),
  costs: [],
  settings: {},
  paydays: {},
  loadedAt: 0,
};

const listeners = new Set();
let queued = false;
export const subscribe = (fn) => listeners.add(fn);
export function changed() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    listeners.forEach((fn) => fn());
  });
}

const call = (name, params = {}) => rpc(name, { p_pin: state.pin, ...params });

export async function load() {
  if (state.status !== 'ready') {
    state.status = 'loading';
    changed();
  }
  try {
    const reply = await call('host_planner');
    state.items = new Map((reply.items || []).map((item) => [item.id, item]));
    state.costs = reply.costs || [];
    state.settings = reply.settings || {};
    state.paydays = reply.paydays || {};
    state.status = 'ready';
    state.error = '';
    state.loadedAt = Date.now();
  } catch (error) {
    // A refresh that fails keeps what's on screen; only a first load shows the error.
    if (isNotSetUp(error)) state.status = 'missing';
    // The guest list took this PIN (the planner only opens after it), so the planner's copy isn't set.
    else if (isWrongPin(error)) state.status = 'nopin';
    else if (state.status !== 'ready') {
      state.status = 'error';
      state.error = error.message;
    }
  }
  changed();
}

// --- Items ----------------------------------------------------------------------------------------------------
const byCreated = (a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1);
export const items = (kind) => [...state.items.values()].filter((item) => item.kind === kind).sort(byCreated);
export const item = (id) => state.items.get(id) || null;
const keep = (row) => {
  if (row.deleted_at) state.items.delete(row.id);
  else state.items.set(row.id, row);
};

/** Save details for an item (new when there's no id). base: the updated_at it was opened at, to catch clashes. */
export async function save(kind, data, { id, base = null, replace = false } = {}) {
  const row = await call('host_planner_save', { p_item: { id: id || newId(kind.slice(0, 2)), kind, data, base, replace } });
  keep(row);
  changed();
  return row;
}

/** Change a field or two at once on screen, then save (no clash check: other fields are left as they are). */
export async function quick(id, patch) {
  const current = state.items.get(id);
  if (!current) return;
  const before = current.data;
  const after = Object.fromEntries(Object.entries({ ...before, ...patch }).filter(([, v]) => v !== null && v !== undefined));
  state.items.set(id, { ...current, data: after });
  changed();
  try {
    keep(await call('host_planner_save', { p_item: { id, kind: current.kind, data: patch } }));
  } catch (error) {
    const now = state.items.get(id);
    if (now) state.items.set(id, { ...now, data: before });
    throw error;
  } finally {
    changed();
  }
}

export async function addMany(list) {
  const rows = [];
  for (let at = 0; at < list.length; at += 200) {
    const batch = list.slice(at, at + 200).map(({ kind, data, id }) => ({ id: id || newId(kind.slice(0, 2)), kind, data }));
    rows.push(...await call('host_planner_add_many', { p_items: batch }));
  }
  rows.forEach(keep);
  changed();
  return rows;
}

export async function remove(id) {
  keep(await call('host_planner_delete', { p_id: id }));
  changed();
}
export async function restore(id) {
  keep(await call('host_planner_delete', { p_id: id, p_restore: true }));
  changed();
}

/** Put guests at a table (taking them off any other), or off every table when tableId is null. */
export async function seat(guestIds, tableId) {
  const rows = await call('host_planner_seat', { p_guest_ids: guestIds, p_table_id: tableId || null });
  rows.forEach(keep);
  changed();
}

export async function setting(key, value) {
  const all = await call('host_planner_setting_save', { p_key: key, p_value: value });
  state.settings = all || {};
  changed();
}

// --- Budget (synced with Paydays) ----------------------------------------------------------------------------
/**
 * One budget line as it will be once Paydays has the planner's waiting change: Paydays' copy with the waiting
 * fields on top. state: null (in step), 'add', 'edit' or 'delete' (waiting for Paydays).
 */
export function costView(row) {
  const data = row.data || {};
  const op = row.pending?.op || null;
  const fields = op && op !== 'delete' ? row.pending.fields || {} : {};
  const view = { ...data, ...fields, id: row.id, state: op, extra: row.extra || {}, updated_at: row.updated_at };
  if ('pay' in fields) {
    view.paid = fields.pay === 'fund' || fields.pay === 'outside';
    view.paidOutside = fields.pay === 'outside';
    if (fields.pay !== 'outside') view.paidBy = undefined;
    if (fields.pay !== 'outside' || 'paidBy' in fields) view.paidSplit = undefined;
    if (fields.pay === 'no') view.paidOn = undefined;
  }
  view.pay = view.paid ? (view.paidOutside ? 'outside' : 'fund') : 'no';
  view.amount = Number(view.amount) || 0;
  view.spent = Number(view.spent) || 0;
  return view;
}
export const costs = () => state.costs.map(costView);

const keepCost = (row) => {
  const at = state.costs.findIndex((c) => c.id === row.id);
  if (row.removed) {
    if (at >= 0) state.costs.splice(at, 1);
  } else if (at >= 0) state.costs[at] = row;
  else state.costs.push(row);
  changed();
};

/** fields: only what changed, in Paydays' terms (name, amount, category, due, pay, paidBy, paidOn). */
export async function saveCost(id, fields, extra = null) {
  const row = await call('host_planner_cost_save', { p_id: id || newId('c'), p_fields: fields, p_extra: extra });
  keepCost(row);
  return row;
}
export async function deleteCost(id, { undo = false } = {}) {
  keepCost(await call('host_planner_cost_delete', { p_id: id, p_undo: undo }));
}
export async function paydaysKey(renew = false) {
  const reply = await call('host_planner_paydays_key', { p_new: renew });
  state.paydays = { ...state.paydays, has_key: true, key_created_at: renew || !state.paydays.key_created_at ? new Date().toISOString() : state.paydays.key_created_at };
  changed();
  return reply.key;
}
