// Bookings: suppliers and services, from "to find" to "paid in full", with their contacts and key dates.

import { items, item, save, quick, costs } from '../store.js';
import { esc, money, dueLabel, dueState, formatTime } from '../util.js';
import { openForm } from '../ui.js';
import { SUPPLIER_STATUS, SERVICES } from '../kinds.js';
import { STARTER_SUPPLIERS } from '../templates.js';
import { removeWithUndo, addStarter, linkOut, telLink, mailLink, empty, section } from './common.js';
import { openCostForm } from './budget.js';
import { editTask } from './todo.js';

const fields = () => [
  { name: 'service', label: 'What for', list: SERVICES, half: true, max: 40, required: true, placeholder: 'e.g. Photographer' },
  { name: 'status', label: 'Where it’s at', type: 'select', options: SUPPLIER_STATUS, half: true, default: 'idea' },
  { name: 'name', label: 'Business or person', max: 80 },
  { name: 'contact', label: 'Contact person', half: true, max: 80 },
  { name: 'phone', label: 'Phone', type: 'tel', half: true, max: 40 },
  { name: 'email', label: 'Email', type: 'email', half: true, max: 120 },
  { name: 'url', label: 'Website', type: 'url', half: true, max: 500 },
  { name: 'quote', label: 'Quote', type: 'money', half: true },
  { name: 'arrive', label: 'Arrives on the day', type: 'time', half: true },
  { name: 'deposit_due', label: 'Deposit due', type: 'date', half: true },
  { name: 'balance_due', label: 'Final payment due', type: 'date', half: true },
  { name: 'notes', label: 'Notes', type: 'textarea', max: 4000, hint: 'What’s included, questions to ask, what they need from you.' },
];

export function editSupplier(supplier) {
  return openForm({
    title: supplier ? 'Edit booking' : 'New booking',
    fields: fields(),
    values: supplier ? supplier.data : { status: 'idea' },
    submitLabel: supplier ? 'Save booking' : 'Add booking',
    onSubmit: (v, { force }) => save('supplier', v, { id: supplier?.id, base: force ? null : supplier?.updated_at }),
    onDelete: supplier ? () => removeWithUndo(supplier, 'Booking') : null,
  });
}

const title = (d) => d.name || d.service || 'Untitled booking';
const dated = (label, iso, done) => (iso ? `<span class="planner-due${!done && dueState(iso) ? ` planner-due--${dueState(iso)}` : ''}">${esc(label)}: ${esc(dueLabel(iso, { done }).replace(/^Due /, ''))}</span>` : '');

function card(s) {
  const d = s.data;
  const linked = costs().filter((c) => c.extra.supplier === s.id && c.state !== 'delete');
  const budgeted = linked.reduce((sum, c) => sum + c.amount, 0);
  const paid = linked.reduce((sum, c) => sum + (c.paid ? c.amount : Math.min(c.spent, c.amount)), 0);
  const settled = d.status === 'paid' || d.status === 'no';
  const contact = [d.contact ? `<span>${esc(d.contact)}</span>` : '', telLink(d.phone), mailLink(d.email), d.url ? linkOut(d.url) : ''].filter(Boolean).join('');
  const money1 = [
    d.quote != null ? `<span>Quote ${money(d.quote)}</span>` : '',
    linked.length ? `<a class="planner-link" href="#planner/budget">Budget ${money(budgeted)}${paid ? `, ${money(paid)} paid` : ''}</a>` : '',
    dated('Deposit', d.deposit_due, settled || paid > 0),
    dated('Final payment', d.balance_due, settled),
    d.arrive ? `<span>Arrives ${esc(formatTime(d.arrive))}</span>` : '',
  ].filter(Boolean).join('');
  return `
    <article class="planner-card planner-supplier planner-supplier--${esc(d.status || 'idea')}">
      <div class="planner-card__top">
        <div>
          <p class="planner-eyebrow">${esc(d.service || 'Booking')}</p>
          <h3><button type="button" class="planner-row__title" data-action="edit" data-id="${esc(s.id)}">${esc(d.name || 'Who? Add their name')}</button></h3>
        </div>
        <label class="planner-status"><span class="visually-hidden">Where ${esc(title(d))} is at</span>
          <select data-change="status" data-id="${esc(s.id)}" data-focus="status-${esc(s.id)}">${SUPPLIER_STATUS.map((o) => `<option value="${o.value}" ${o.value === (d.status || 'idea') ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
        </label>
      </div>
      ${contact ? `<p class="planner-meta">${contact}</p>` : ''}
      ${money1 ? `<p class="planner-meta">${money1}</p>` : ''}
      ${d.notes ? `<p class="planner-notes">${esc(d.notes)}</p>` : ''}
      <div class="planner-card__actions" data-print-hide>
        ${linked.length ? '' : `<button type="button" class="text-link" data-action="toBudget" data-id="${esc(s.id)}">Add to budget</button>`}
        <button type="button" class="text-link" data-action="task" data-id="${esc(s.id)}">Add a task</button>
      </div>
    </article>`;
}

export const bookingSummary = () => {
  const list = items('supplier').filter((s) => s.data.status !== 'no');
  const booked = list.filter((s) => s.data.status === 'booked' || s.data.status === 'paid').length;
  return { total: list.length, booked, toBook: list.length - booked };
};

export default {
  id: 'bookings',
  label: 'Bookings',
  title: 'Bookings',
  render() {
    const all = items('supplier');
    const add = '<button type="button" class="host-action host-action--primary" data-action="add">Add a booking</button>';
    if (!all.length) {
      return empty('Keep every supplier in one place: who they are, how to reach them, what’s paid and when they arrive.',
        `${add}<button type="button" class="host-action" data-action="starter">Add the usual list (${STARTER_SUPPLIERS.length})</button>`);
    }
    const s = bookingSummary();
    const stats = `<div class="host-stats planner-stats">
      <article><strong>${s.booked}</strong><span>Booked</span></article>
      <article><strong>${s.toBook}</strong><span>Still to book</span></article></div>`;
    const body = SUPPLIER_STATUS.map((status) => {
      const list = all.filter((x) => (x.data.status || 'idea') === status.value)
        .sort((a, b) => title(a.data).localeCompare(title(b.data)));
      return list.length ? section(status.label, `<div class="planner-cards">${list.map(card).join('')}</div>`, { count: list.length }) : '';
    }).join('');
    return `${stats}<div class="planner-toolbar" data-print-hide>${add}</div>${body}`;
  },
  actions: {
    add: () => editSupplier(null),
    edit: (el) => editSupplier(item(el.dataset.id)),
    status: (el) => quick(el.dataset.id, { status: el.value }),
    starter: () => addStarter(STARTER_SUPPLIERS, 'bookings to fill in'),
    toBudget(el) {
      const d = item(el.dataset.id)?.data || {};
      return openCostForm(null, {
        name: d.name ? `${d.service || 'Booking'}: ${d.name}` : d.service,
        amount: d.quote ?? null, category: d.service, due: d.balance_due || d.deposit_due, supplier: el.dataset.id,
      });
    },
    task(el) {
      const d = item(el.dataset.id)?.data || {};
      return editTask(null, { supplier: el.dataset.id, title: `${d.service || 'Booking'}: ` });
    },
  },
};

