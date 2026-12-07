// Overview: where everything's at, and what's coming up in the next few weeks.

import { state, items, item } from '../store.js';
import { esc, money, plural, dueLabel, dueState, daysUntil, isISODate } from '../util.js';
import { STARTER_TASKS, STARTER_SUPPLIERS, STARTER_ZONES, STARTER_EVENTS, STARTER_JOBS } from '../templates.js';
import { addStarter, section } from './common.js';
import { budgetSummary, costsDue } from './budget.js';
import { taskSummary, taskRow, toggleTask, editTask } from './todo.js';
import { bookingSummary } from './bookings.js';
import { shoppingSummary } from './shopping.js';
import { seatingSummary } from './seating.js';
import { helperSummary } from './helpers.js';

const STARTERS = {
  tasks: { list: STARTER_TASKS, what: 'tasks', kind: 'task', label: 'A to-do checklist' },
  bookings: { list: STARTER_SUPPLIERS, what: 'bookings to fill in', kind: 'supplier', label: 'The usual bookings' },
  areas: { list: STARTER_ZONES, what: 'decor areas', kind: 'zone', label: 'Decor areas' },
  timeline: { list: STARTER_EVENTS, what: 'run sheet items', kind: 'event', label: 'A run sheet for the day' },
  jobs: { list: STARTER_JOBS, what: 'jobs', kind: 'job', label: 'Jobs to share out' },
};

const stat = (href, value, label, note = '', tone = '') => `
  <a class="planner-stat${tone ? ` planner-stat--${tone}` : ''}" href="${href}">
    <strong>${value}</strong><span>${esc(label)}</span>${note ? `<em>${esc(note)}</em>` : ''}</a>`;

function comingUp() {
  const soon = (iso) => isISODate(iso) && daysUntil(iso) <= 30;
  const entries = [];
  items('task').filter((t) => !t.data.done && soon(t.data.due)).forEach((t) => entries.push({ date: t.data.due, html: taskRow(t) }));
  costsDue().filter((c) => soon(c.due)).forEach((c) => entries.push({
    date: c.due,
    html: `<li class="planner-row"><span class="planner-row__icon" aria-hidden="true">$</span><div class="planner-row__body">
      <a class="planner-row__title" href="#planner/budget">Pay ${esc(c.name)}: ${money(c.amount - (c.spent || 0))}</a>
      <p class="planner-meta"><span class="planner-due${dueState(c.due) ? ` planner-due--${dueState(c.due)}` : ''}">${esc(dueLabel(c.due))}</span></p></div></li>`,
  }));
  items('supplier').filter((s) => !['paid', 'no'].includes(s.data.status)).forEach((s) => {
    [['deposit_due', 'Deposit'], ['balance_due', 'Final payment']].forEach(([key, label]) => {
      const iso = s.data[key];
      if (!soon(iso)) return;
      entries.push({
        date: iso,
        html: `<li class="planner-row"><span class="planner-row__icon" aria-hidden="true">✓</span><div class="planner-row__body">
          <a class="planner-row__title" href="#planner/bookings">${label}: ${esc(s.data.name || s.data.service || 'booking')}</a>
          <p class="planner-meta"><span class="planner-due${dueState(iso) ? ` planner-due--${dueState(iso)}` : ''}">${esc(dueLabel(iso))}</span></p></div></li>`,
      });
    });
  });
  entries.sort((a, b) => a.date.localeCompare(b.date));
  return entries;
}

export default {
  id: 'overview',
  label: 'Overview',
  title: 'Where things are at',
  render(ctx) {
    const t = taskSummary();
    const b = budgetSummary();
    const k = bookingSummary();
    const sh = shoppingSummary();
    const se = seatingSummary(ctx);
    const h = helperSummary();
    const stats = `<div class="planner-stats-grid">
      ${stat('#planner/todo', t.open, 'To do', t.text, t.overdue ? 'warn' : '')}
      ${b.synced || b.count
        ? stat('#planner/budget', money(b.paid), `Paid of ${money(b.total)}`, b.left ? `${money(b.left)} to go` : 'All paid', '')
        : stat('#planner/budget', '–', 'Budget', 'Connect Paydays')}
      ${stat('#planner/bookings', `${k.booked}/${k.total}`, 'Booked', k.toBook ? `${k.toBook} still to book` : k.total ? 'All booked' : 'Add your suppliers')}
      ${stat('#planner/shopping', sh.left, 'Still to get', sh.cost ? `About ${money(sh.cost)}` : '')}
      ${stat('#planner/seating', `${se.seated}/${se.coming}`, 'Seated', se.tables ? plural(se.tables, 'table') : 'No tables yet')}
      ${stat('#planner/helpers', h.jobs, 'Jobs', h.unassigned ? `${h.unassigned} need someone` : h.jobs ? 'All shared out' : '', h.unassigned ? 'warn' : '')}
    </div>`;
    const entries = comingUp();
    const upcoming = section('Coming up', entries.length
      ? `<ul class="planner-list">${entries.slice(0, 14).map((e) => e.html).join('')}</ul>${entries.length > 14 ? `<p class="planner-muted">And ${entries.length - 14} more on the To do, Budget and Bookings pages.</p>` : ''}`
      : '<p class="planner-muted">Nothing due in the next 30 days. Give tasks, payments and bookings a date to see them here.</p>',
    { count: entries.length || null });
    const unstarted = Object.entries(STARTERS).filter(([, s]) => !items(s.kind).length);
    const starters = unstarted.length ? section('Start from a ready-made list', `
      <p class="planner-muted">Each one adds a list you can change or delete. Times follow the website: ceremony at 3 pm, reception at 5 pm, out of the cabins by 10 am.</p>
      <div class="planner-empty__actions">${unstarted.map(([id, s]) => `<button type="button" class="host-action" data-action="starter" data-what="${id}">${esc(s.label)} (${s.list.length})</button>`).join('')}</div>`) : '';
    const sync = state.paydays.synced_at && b.waiting
      ? `<p class="planner-callout">${plural(b.waiting, 'budget change')} waiting for Paydays. They go through the next time Paydays is open.</p>` : '';
    return stats + sync + upcoming + starters;
  },
  actions: {
    toggle: (el) => toggleTask(el.dataset.id, el.checked),
    edit: (el) => editTask(item(el.dataset.id)),
    starter(el) {
      const s = STARTERS[el.dataset.what];
      return s ? addStarter(s.list, s.what) : undefined;
    },
  },
};
