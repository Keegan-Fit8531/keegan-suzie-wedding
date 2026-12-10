// Budget: the wedding goal's costs, kept the same as Paydays. Paydays owns the money: a change made here waits
// (marked "waiting for Paydays") until Paydays next syncs and makes it with its own rules.

import { state, costs, saveCost, deleteCost, paydaysKey, item } from '../store.js';
import { API_URL, API_KEY, preview } from '../api.js';
import { esc, money, formatDate, dueLabel, dueState, ago, plural, todayISO, daysUntil, isISODate } from '../util.js';
import { openForm, toast, confirmBox, copyText } from '../ui.js';
import { supplierOptions } from '../kinds.js';
import { tag, linkOut, empty, section } from './common.js';

const PAYDAYS_URL = 'https://keegan-fit8531.github.io/budget-app/';
const ui = { connect: false, key: '', paydaysUrl: preview ? 'http://localhost:5173/' : PAYDAYS_URL };

const b64url = (text) => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const connectionCode = (key) => b64url(JSON.stringify({ v: 1, url: API_URL, apikey: API_KEY, key }));
const connectLink = (key) => `${String(ui.paydaysUrl || PAYDAYS_URL).trim().replace(/#.*$/, '')}#/wedding/${connectionCode(key)}`;

// --- Sums ------------------------------------------------------------------------------------------------------
const paidPart = (c) => (c.paid ? c.amount : Math.min(c.spent || 0, c.amount));
export function budgetSummary() {
  const list = costs().filter((c) => c.state !== 'delete');
  const total = list.reduce((s, c) => s + c.amount, 0);
  const paid = list.reduce((s, c) => s + paidPart(c), 0);
  const goal = state.paydays.goal || {};
  return {
    count: list.length, total, paid, left: total - paid,
    saved: Number.isFinite(goal.saved) ? goal.saved : null,
    target: Number.isFinite(goal.target) ? goal.target : null,
    synced: Boolean(state.paydays.synced_at),
    waiting: state.costs.filter((c) => c.pending).length,
  };
}
/** Unpaid costs with a due date, soonest first. */
export const costsDue = () => costs().filter((c) => !c.paid && c.state !== 'delete' && isISODate(c.due)).sort((a, b) => a.due.localeCompare(b.due));

// --- The form ----------------------------------------------------------------------------------------------------
const norm = (v) => (v === undefined || v === '' ? null : v);
const splitLabel = (split) => (split || []).map((s) => `${s.person} ${money(s.amount)}`).join(' + ');

/** Add a cost (cost null; preset fills it in, e.g. from a booking) or change one. */
export function openCostForm(cost, preset = {}) {
  const people = state.paydays.people || [];
  const categories = [...new Set([...(state.paydays.categories || []), ...costs().map((c) => c.category).filter(Boolean)])];
  const split = cost?.paidSplit?.length ? cost.paidSplit : null;
  const whoOptions = [...(split ? [{ value: '', label: `As in Paydays (${splitLabel(split)})` }] : []), ...people.map((p) => ({ value: p, label: p }))];
  const values = cost
    ? { ...cost, supplier: cost.extra.supplier, link: cost.extra.link, note: cost.extra.note, item: cost.extra.item }
    : { pay: 'no', ...preset };
  const fields = [
    { name: 'name', label: 'What it’s for', required: true, max: 80 },
    { name: 'amount', label: 'Amount', type: 'money', required: true, half: true },
    { name: 'category', label: 'Category', list: categories, half: true, max: 40, placeholder: 'e.g. Venue' },
    { name: 'due', label: 'Due by', type: 'date', half: true },
    {
      name: 'pay', label: 'Paid?', type: 'select', half: true, options: [
        { value: 'no', label: 'Not yet' },
        { value: 'fund', label: 'Yes, from the wedding fund' },
        { value: 'outside', label: 'Yes, paid another way' },
      ],
    },
    whoOptions.length
      ? { name: 'paidBy', label: 'Who paid', type: 'select', options: whoOptions, half: true, show: (v) => v.pay === 'outside' }
      : { name: 'paidBy', label: 'Who paid', half: true, max: 40, show: (v) => v.pay === 'outside' },
    { name: 'paidOn', label: 'Paid on', type: 'date', half: true, show: (v) => v.pay !== 'no' },
    { name: 'supplier', label: 'Booking', type: 'select', options: supplierOptions(), half: true },
    { name: 'link', label: 'Link (quote, invoice)', type: 'url', half: true, max: 500 },
    { name: 'note', label: 'Note', type: 'textarea', rows: 3, max: 1000 },
  ];
  const intro = state.paydays.synced_at
    ? 'Paydays gets this the next time it syncs. Notes, links and bookings stay in the planner.'
    : 'This goes to Paydays once Paydays is connected (see the top of this page). Notes, links and bookings stay in the planner.';
  return openForm({
    title: cost ? 'Edit cost' : 'New cost',
    intro: esc(intro),
    fields,
    values,
    submitLabel: cost ? 'Save cost' : 'Add cost',
    onSubmit: async (v) => {
      // Paydays takes only costs over $0 (anything else would wait here for good).
      if (!(v.amount > 0)) throw new Error('The amount needs to be more than $0.');
      const next = {
        name: v.name, amount: v.amount, category: v.category || 'Other', due: v.due, pay: v.pay,
        paidBy: v.pay === 'outside' ? v.paidBy : null,
        paidOn: v.pay === 'no' ? null : (v.paidOn || todayISO()),
      };
      const extra = { supplier: v.supplier, link: v.link, note: v.note, item: values.item || null };
      let changes = {};
      if (!cost) changes = Object.fromEntries(Object.entries(next).filter(([, x]) => x != null));
      else {
        for (const [key, value] of Object.entries(next)) if (norm(value) !== norm(cost[key])) changes[key] = value;
        // Leaving a split payment as Paydays has it isn't a change.
        if (split && changes.paidBy === null && !('pay' in changes)) delete changes.paidBy;
      }
      const kept = (x) => JSON.stringify(Object.entries(x).filter(([, v]) => v != null).sort());
      if (cost && !Object.keys(changes).length && kept(extra) === kept(cost.extra)) return;
      await saveCost(cost?.id, changes, extra);
    },
    onDelete: cost ? () => removeCost(cost) : null,
  });
}

async function removeCost(cost) {
  if (cost.state === 'add') {
    if (!await confirmBox(`Remove “${cost.name}”? It hasn’t gone to Paydays yet.`, { yes: 'Remove' })) return false;
    await deleteCost(cost.id);
    toast('Removed.');
    return true;
  }
  await deleteCost(cost.id);
  toast(`“${cost.name}” will be removed from Paydays next time it syncs.`, { action: 'Undo', onAction: () => deleteCost(cost.id, { undo: true }) });
  return true;
}

// --- Markup --------------------------------------------------------------------------------------------------------
function paidText(c) {
  if (c.paid) {
    const when = c.paidOn ? ` ${formatDate(c.paidOn, { weekday: false })}` : '';
    if (!c.paidOutside) return `Paid from the fund${when}`;
    const who = c.paidSplit?.length ? splitLabel(c.paidSplit) : c.paidBy;
    return `Paid${who ? ` by ${who}` : ' another way'}${when}`;
  }
  return c.spent > 0 ? `${money(c.spent)} paid so far` : '';
}

function costRow(c) {
  const supplier = c.extra.supplier ? item(c.extra.supplier) : null;
  const waitingWord = state.paydays.synced_at ? 'waiting for Paydays' : 'goes to Paydays when connected';
  const badge = c.state === 'add' ? tag(`New, ${waitingWord}`, 'wait')
    : c.state === 'edit' ? tag(`Changed, ${waitingWord}`, 'wait')
      : c.state === 'delete' ? tag(`Removing, ${waitingWord}`, 'wait') : '';
  const due = !c.paid && c.due ? `<span class="planner-due${dueState(c.due) ? ` planner-due--${dueState(c.due)}` : ''}">${esc(dueLabel(c.due))}</span>` : '';
  const paid = paidText(c);
  const meta = [
    paid ? `<span class="planner-paid${c.paid ? ' is-paid' : ''}">${esc(paid)}</span>` : '',
    due, badge,
    supplier ? `<a class="planner-link" href="#planner/bookings">${esc(supplier.data.name || supplier.data.service || 'Booking')}</a>` : '',
    c.extra.link ? linkOut(c.extra.link) : '',
    c.state === 'edit' || c.state === 'delete' ? `<button type="button" class="text-link" data-action="undoChange" data-id="${esc(c.id)}">Undo ${c.state === 'delete' ? 'remove' : 'change'}</button>` : '',
  ].filter(Boolean).join('');
  return `
    <li class="planner-row planner-cost${c.state === 'delete' ? ' is-removing' : ''}${c.paid ? ' is-paid' : ''}">
      <div class="planner-row__body">
        <button type="button" class="planner-row__title" data-action="edit" data-id="${esc(c.id)}">${esc(c.name || 'Untitled cost')}</button>
        ${meta ? `<p class="planner-meta">${meta}</p>` : ''}
        ${c.extra.note ? `<p class="planner-notes">${esc(c.extra.note)}</p>` : ''}
      </div>
      <p class="planner-cost__amount">${money(c.amount)}</p>
    </li>`;
}

function paydaysCard() {
  const p = state.paydays;
  const waiting = state.costs.filter((c) => c.pending).length;
  const newKeyUnused = p.synced_at && p.key_created_at && Date.parse(p.key_created_at) > Date.parse(p.synced_at);
  let status;
  if (!p.synced_at) {
    status = `<h2>Connect Paydays</h2>
      <p>Connect your Paydays app so this budget and your Paydays wedding goal stay the same: costs, what’s paid, and what’s saved.
      ${state.costs.length ? 'The costs added here will go to Paydays when it connects.' : ''}</p>`;
  } else {
    const goal = p.goal?.name ? ` with your “${esc(p.goal.name)}” goal` : '';
    status = `<h2>Synced with Paydays</h2>
      <p>Last synced${goal} ${esc(ago(p.synced_at))}. ${waiting ? `${plural(waiting, 'change')} waiting: they go through the next time Paydays is open.` : 'Everything here is in Paydays.'}
      ${newKeyUnused ? ' You made a new link since then: Paydays syncs again once it’s opened from that link.' : ''}</p>`;
  }
  const panel = ui.connect && ui.key ? `
    <div class="planner-connect">
      ${preview ? `<label class="form-field planner-field"><span class="form-field__heading">Paydays address <span>Local preview: your Paydays running with npm run dev</span></span>
        <input data-input="paydaysUrl" data-keep="paydays-url" data-focus="paydays-url" value="${esc(ui.paydaysUrl)}" /></label>` : ''}
      <ol>
        <li>On the phone or computer where you use Paydays, open this link (if Paydays is an app on your home screen, use the code below instead):
          <div class="planner-connect__row"><a class="host-action host-action--primary" href="${esc(connectLink(ui.key))}" target="_blank" rel="noopener">Open Paydays</a>
          <button type="button" class="host-action" data-action="copy" data-what="link">Copy link</button></div></li>
        <li>Or, in Paydays, go to Settings, then Wedding planner, and paste this code:
          <div class="planner-connect__row"><input class="planner-code" readonly value="${esc(connectionCode(ui.key))}" aria-label="Connection code" />
          <button type="button" class="host-action" data-action="copy" data-what="code">Copy code</button></div></li>
        <li>Choose your wedding goal in Paydays. It sends its costs here, and syncs whenever it’s open.</li>
      </ol>
      <p class="planner-muted">Keep this link to yourselves: it lets Paydays change the budget here. If it gets out, choose New link and the old one stops working.</p>
      <div class="planner-connect__row"><button type="button" class="host-action" data-action="hideConnect">Done</button>
      <button type="button" class="host-action host-action--danger" data-action="newKey">New link</button></div>
    </div>` : '';
  const button = ui.connect ? '' : `<button type="button" class="host-action${p.synced_at ? '' : ' host-action--primary'}" data-action="connect">${p.synced_at ? 'Connect another device' : 'Connect Paydays'}</button>`;
  return `<div class="planner-card planner-paydays" data-print-hide>${status}${button}${panel}</div>`;
}

export default {
  id: 'budget',
  label: 'Budget',
  title: 'Budget',
  render() {
    const list = costs();
    const s = budgetSummary();
    const stats = `
      <div class="host-stats planner-stats">
        <article><strong>${money(s.total)}</strong><span>Costs</span></article>
        <article><strong>${money(s.paid)}</strong><span>Paid</span></article>
        <article><strong>${money(s.left)}</strong><span>Still to pay</span></article>
        ${s.saved != null ? `<article><strong>${money(s.saved)}</strong><span>Saved in the fund</span></article>` : ''}
        ${s.saved != null && s.saved < s.left ? `<article><strong>${money(s.left - s.saved)}</strong><span>Still to save</span></article>`
          : s.target != null ? `<article><strong>${money(s.target)}</strong><span>Goal</span></article>` : ''}
      </div>`;
    const add = '<button type="button" class="host-action host-action--primary" data-action="add">Add a cost</button>';
    if (!list.length) {
      return paydaysCard() + empty(state.paydays.synced_at
        ? 'Your Paydays wedding goal has no costs yet. Add one here or in Paydays.'
        : 'No costs yet. Connect Paydays to bring in your wedding goal’s costs, or add them here.', add);
    }
    const order = state.paydays.categories || [];
    const groups = [...new Set(list.map((c) => c.category || 'Other'))]
      .sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999) || a.localeCompare(b));
    const body = groups.map((category) => {
      const rows = list.filter((c) => (c.category || 'Other') === category);
      const live = rows.filter((c) => c.state !== 'delete');
      const total = live.reduce((sum, c) => sum + c.amount, 0);
      const left = live.reduce((sum, c) => sum + c.amount - paidPart(c), 0);
      return section(category, `<ul class="planner-list">${rows.map(costRow).join('')}</ul>
        <p class="planner-subtotal"><span>${left ? `${money(left)} still to pay` : 'All paid'}</span><strong>${money(total)}</strong></p>`, { count: rows.length });
    }).join('');
    const due = costsDue().filter((c) => daysUntil(c.due) <= 30);
    const soon = due.length ? `<p class="planner-callout">${plural(due.length, 'payment')} due in the next 30 days: ${due.slice(0, 4).map((c) => `${esc(c.name)} (${esc(dueLabel(c.due))})`).join(', ')}${due.length > 4 ? '…' : ''}</p>` : '';
    return `${paydaysCard()}${stats}${soon}<div class="planner-toolbar" data-print-hide>${add}</div>${body}`;
  },
  actions: {
    add: () => openCostForm(null),
    edit(el) {
      const cost = costs().find((c) => c.id === el.dataset.id);
      if (cost) return openCostForm(cost);
      return undefined;
    },
    async undoChange(el) {
      await deleteCost(el.dataset.id, { undo: true });
      toast('Back to how Paydays has it.');
    },
    async connect(el, event, ctx) {
      ui.key = await paydaysKey(false);
      ui.connect = true;
      ctx.render();
    },
    hideConnect(el, event, ctx) {
      ui.connect = false;
      ctx.render();
    },
    async newKey(el, event, ctx) {
      if (!await confirmBox('Make a new link? Paydays stops syncing until it’s opened from the new link, on every device that used the old one.', { yes: 'Make a new link' })) return;
      ui.key = await paydaysKey(true);
      ctx.render();
      toast('New link made. Open it in Paydays to reconnect.');
    },
    async copy(el) {
      const text = el.dataset.what === 'code' ? connectionCode(ui.key) : connectLink(ui.key);
      toast(await copyText(text) ? (el.dataset.what === 'code' ? 'Code copied.' : 'Link copied.') : 'Couldn’t copy. Select it and copy it yourself.');
    },
    paydaysUrl(el) {
      ui.paydaysUrl = el.value;
      // Update the link in place rather than redrawing while typing.
      const open = el.closest('.planner-connect')?.querySelector('a.host-action--primary');
      if (open) open.href = connectLink(ui.key);
    },
  },
};
