// Run sheet: what happens when, where, and who's on it, for the day before, the day, and the morning after.

import { items, item, save } from '../store.js';
import { esc, DAYS, WEDDING_DATE, formatDate, formatTime } from '../util.js';
import { openForm } from '../ui.js';
import { zoneOptions, zoneName, personOptions, personName } from '../kinds.js';
import { STARTER_EVENTS } from '../templates.js';
import { removeWithUndo, addStarter, empty, chips } from './common.js';

const ui = { day: WEDDING_DATE };

const fields = () => [
  { name: 'title', label: 'What’s happening', required: true, max: 120 },
  { name: 'date', label: 'Day', type: 'date', half: true, required: true },
  { name: 'time', label: 'Starts', type: 'time', half: true },
  { name: 'end', label: 'Ends', type: 'time', half: true },
  { name: 'zone', label: 'Where', type: 'select', options: zoneOptions(), half: true },
  { name: 'place', label: 'Or somewhere else', half: true, max: 80 },
  { name: 'people', label: 'Who’s on it', type: 'checks', options: personOptions(), empty: 'Add helpers on the Helpers page to choose them here.' },
  { name: 'who', label: 'Anyone else', max: 120, placeholder: 'e.g. Photographer, caterers' },
  { name: 'notes', label: 'Notes', type: 'textarea', max: 2000 },
];

export function editEvent(row, preset = {}) {
  return openForm({
    title: row ? 'Edit run sheet item' : 'Add to the run sheet',
    fields: fields(),
    values: row ? row.data : { date: ui.day === 'other' ? WEDDING_DATE : ui.day, ...preset },
    submitLabel: row ? 'Save' : 'Add',
    onSubmit: async (v, { force }) => {
      await save('event', v, { id: row?.id, base: force ? null : row?.updated_at });
      if (v.date !== ui.day && DAYS.some((d) => d.date === v.date)) ui.day = v.date;
    },
    onDelete: row ? () => removeWithUndo(row, 'Run sheet item') : null,
  });
}

const byTime = (a, b) => (a.data.time || '99').localeCompare(b.data.time || '99') || (a.created_at < b.created_at ? -1 : 1);
export const eventWho = (d) => [...(d.people || []).map(personName).filter(Boolean), d.who].filter(Boolean).join(', ');
export const eventWhere = (d) => zoneName(d.zone) || d.place || '';

function row(e) {
  const d = e.data;
  const when = d.time ? `${formatTime(d.time)}${d.end ? `–${formatTime(d.end)}` : ''}` : 'Any time';
  const where = eventWhere(d);
  const who = eventWho(d);
  return `
    <li class="planner-event">
      <p class="planner-event__time">${esc(when)}</p>
      <div class="planner-row__body">
        <button type="button" class="planner-row__title" data-action="edit" data-id="${esc(e.id)}">${esc(d.title)}</button>
        ${where || who ? `<p class="planner-meta">${where ? `<span>${esc(where)}</span>` : ''}${who ? `<span>${esc(who)}</span>` : ''}</p>` : ''}
        ${d.notes ? `<p class="planner-notes">${esc(d.notes)}</p>` : ''}
      </div>
    </li>`;
}

export default {
  id: 'schedule',
  label: 'Run sheet',
  title: 'Run sheet',
  render() {
    const all = items('event');
    const add = '<button type="button" class="host-action host-action--primary" data-action="add">Add to the run sheet</button>';
    if (!all.length) {
      return empty('Plan the day hour by hour: setup, ceremony at 3 pm, reception at 5 pm, and packing down before 10 am the next morning.',
        `${add}<button type="button" class="host-action" data-action="starter">Start from a suggested timeline</button>`);
    }
    const standard = new Set(DAYS.map((d) => d.date));
    const others = [...new Set(all.map((e) => e.data.date).filter((d) => d && !standard.has(d)))].sort();
    const options = [...DAYS.map((d) => ({ value: d.date, label: d.label, count: all.filter((e) => e.data.date === d.date).length })),
      ...(others.length ? [{ value: 'other', label: 'Other days', count: all.filter((e) => !standard.has(e.data.date)).length }] : [])];
    const showDays = ui.day === 'other' ? others : [ui.day];
    const body = showDays.map((date) => {
      const list = all.filter((e) => e.data.date === date).sort(byTime);
      const day = DAYS.find((d) => d.date === date);
      return `<section class="planner-section"><div class="planner-section__head"><h2>${esc(day ? `${day.label}, ${formatDate(date)}` : formatDate(date))}</h2></div>
        ${list.length ? `<ol class="planner-timeline">${list.map(row).join('')}</ol>` : '<p class="planner-muted">Nothing planned for this day yet.</p>'}</section>`;
    }).join('') || '<p class="planner-muted">Nothing planned for this day yet.</p>';
    return `<div class="planner-toolbar" data-print-hide>${chips('day', ui.day, options, 'Day')}${add}
      <button type="button" class="host-action" data-action="print">Print</button></div>${body}`;
  },
  actions: {
    add: () => editEvent(null),
    edit: (el) => editEvent(item(el.dataset.id)),
    day(el, event, ctx) {
      ui.day = el.dataset.value;
      ctx.render();
    },
    starter: () => addStarter(STARTER_EVENTS, 'run sheet items'),
    print: () => window.print(),
  },
};
