// Helpers: who's helping, and who does what to set up, run and pack down the day.

import { items, item, save, addMany, quick } from '../store.js';
import { esc, plural, formatTime, formatDate, ROLE_LABELS } from '../util.js';
import { openForm, toast, copyText } from '../ui.js';
import { JOB_PHASES, ROLES, zoneOptions, zoneName, personOptions, personName, people } from '../kinds.js';
import { STARTER_JOBS } from '../templates.js';
import { removeWithUndo, addStarter, tag, telLink, mailLink, empty, section, chips, tick } from './common.js';
import { eventWhere } from './schedule.js';

const ui = { mode: 'jobs' };

function editPerson(row, ctx) {
  const guests = ctx.guests().filter((g) => !g.slot);
  return openForm({
    title: row ? 'Edit helper' : 'New helper',
    fields: [
      { name: 'name', label: 'Name', required: true, max: 80, list: guests.map((g) => g.name) },
      { name: 'role', label: 'Role', list: ROLES, half: true, max: 40 },
      { name: 'phone', label: 'Phone', type: 'tel', half: true, max: 40 },
      { name: 'email', label: 'Email', type: 'email', max: 120 },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 3, max: 1000 },
    ],
    values: row ? row.data : {},
    submitLabel: row ? 'Save helper' : 'Add helper',
    onSubmit: (v, { force }) => {
      const guest = guests.find((g) => g.name.toLowerCase() === String(v.name).toLowerCase());
      return save('person', { ...v, guest_id: guest?.id || row?.data.guest_id || null }, { id: row?.id, base: force ? null : row?.updated_at });
    },
    onDelete: row ? () => removeWithUndo(row, 'Helper') : null,
  });
}

export function editJob(row, preset = {}) {
  return openForm({
    title: row ? 'Edit job' : 'New job',
    fields: [
      { name: 'title', label: 'Job', required: true, max: 120 },
      { name: 'phase', label: 'When', type: 'select', options: JOB_PHASES, half: true, default: 'setup' },
      { name: 'time', label: 'Time', type: 'time', half: true },
      { name: 'zone', label: 'Where', type: 'select', options: zoneOptions(), half: true },
      { name: 'people', label: 'Who’s doing it', type: 'checks', options: personOptions(), empty: 'Add helpers first (Add a helper, or Add the wedding party).' },
      { name: 'notes', label: 'Instructions', type: 'textarea', max: 2000, hint: 'What to do, what they need, who to ask.' },
      { name: 'done', label: 'Done', type: 'checkbox' },
    ],
    values: row ? row.data : { phase: 'setup', ...preset },
    submitLabel: row ? 'Save job' : 'Add job',
    onSubmit: (v, { force }) => save('job', v, { id: row?.id, base: force ? null : row?.updated_at }),
    onDelete: row ? () => removeWithUndo(row, 'Job') : null,
  });
}

const phaseOrder = (p) => JOB_PHASES.findIndex((x) => x.value === p);
const byPhase = (a, b) => (phaseOrder(a.data.phase) - phaseOrder(b.data.phase)) || (a.data.time || '99').localeCompare(b.data.time || '99');

function jobRow(j, { showPeople = true } = {}) {
  const d = j.data;
  const names = (d.people || []).map(personName).filter(Boolean);
  const meta = [
    d.time ? `<span>${esc(formatTime(d.time))}</span>` : '',
    zoneName(d.zone) ? `<span>${esc(zoneName(d.zone))}</span>` : '',
    showPeople ? (names.length ? `<span>${esc(names.join(', '))}</span>` : tag('Needs someone', 'warn')) : '',
  ].filter(Boolean).join('');
  return `
    <li class="planner-row${d.done ? ' is-done' : ''}">
      ${tick(j.id, d.done, `Done: ${d.title}`)}
      <div class="planner-row__body">
        <button type="button" class="planner-row__title" data-action="editJob" data-id="${esc(j.id)}">${esc(d.title)}</button>
        ${meta ? `<p class="planner-meta">${meta}</p>` : ''}
        ${d.notes ? `<p class="planner-notes">${esc(d.notes)}</p>` : ''}
      </div>
    </li>`;
}

const jobsOf = (personId) => items('job').filter((j) => (j.data.people || []).includes(personId)).sort(byPhase);
const eventsOf = (personId) => items('event').filter((e) => (e.data.people || []).includes(personId))
  .sort((a, b) => `${a.data.date}${a.data.time || ''}`.localeCompare(`${b.data.date}${b.data.time || ''}`));

/** A message to send someone: their jobs and run sheet times. */
function message(person) {
  const lines = [`Hi ${person.data.name.split(' ')[0]}! Here’s what you’re helping with at the wedding (Saturday 20 February):`, ''];
  JOB_PHASES.forEach((phase) => {
    const list = jobsOf(person.id).filter((j) => j.data.phase === phase.value);
    if (!list.length) return;
    lines.push(phase.label);
    list.forEach((j) => lines.push(`• ${j.data.time ? `${formatTime(j.data.time)}: ` : ''}${j.data.title}${zoneName(j.data.zone) ? ` (${zoneName(j.data.zone)})` : ''}${j.data.notes ? `. ${j.data.notes}` : ''}`));
    lines.push('');
  });
  const events = eventsOf(person.id);
  if (events.length) {
    lines.push('On the run sheet');
    events.forEach((e) => lines.push(`• ${formatDate(e.data.date)}${e.data.time ? ` ${formatTime(e.data.time)}` : ''}: ${e.data.title}${eventWhere(e.data) ? ` (${eventWhere(e.data)})` : ''}`));
    lines.push('');
  }
  lines.push('Thank you so much!');
  return lines.join('\n');
}

function partyToAdd(ctx) {
  const have = new Set(items('person').map((p) => p.data.guest_id).filter(Boolean));
  return ctx.guests().filter((g) => !g.slot && ROLE_LABELS[g.type] && !have.has(g.id));
}

export const helperSummary = () => {
  const open = items('job').filter((j) => !j.data.done);
  return { jobs: open.length, unassigned: open.filter((j) => !(j.data.people || []).length).length, people: items('person').length };
};

export default {
  id: 'helpers',
  label: 'Helpers',
  title: 'Who does what',
  render(ctx) {
    const helpers = people();
    const jobs = items('job');
    const party = partyToAdd(ctx);
    const addParty = party.length ? `<button type="button" class="host-action" data-action="addParty">Add the wedding party (${party.length})</button>` : '';
    const peopleStrip = section('Helpers', helpers.length
      ? `<div class="planner-people">${helpers.map((p) => {
        const count = jobsOf(p.id).length;
        return `<button type="button" class="planner-person" data-action="editPerson" data-id="${esc(p.id)}"><strong>${esc(p.data.name)}</strong>
          <span>${esc([p.data.role, count ? plural(count, 'job') : 'No jobs yet'].filter(Boolean).join(' · '))}</span></button>`;
      }).join('')}</div>`
      : '<p class="planner-muted">Add the people helping out, then give them jobs.</p>',
    { count: helpers.length, actions: `<button type="button" class="host-action" data-action="addPerson">Add a helper</button>${addParty}` });
    const toolbar = `<div class="planner-toolbar" data-print-hide>
      <button type="button" class="host-action host-action--primary" data-action="addJob">Add a job</button>
      ${chips('mode', ui.mode, [{ value: 'jobs', label: 'By job' }, { value: 'people', label: 'By person' }], 'View')}
      ${jobs.length ? '' : `<button type="button" class="host-action" data-action="starter">Add common jobs (${STARTER_JOBS.length})</button>`}
      <button type="button" class="host-action" data-action="print">Print</button>
    </div>`;
    if (!jobs.length) return peopleStrip + toolbar + empty('No jobs yet. Add the jobs for setting up, the ceremony, the reception and packing down, then share them out.');
    let body;
    if (ui.mode === 'people') {
      const cards = helpers.map((p) => {
        const mine = jobsOf(p.id);
        const events = eventsOf(p.id);
        return `<article class="planner-card planner-helper">
          <div class="planner-card__top"><div>${p.data.role ? `<p class="planner-eyebrow">${esc(p.data.role)}</p>` : ''}<h3>${esc(p.data.name)}</h3></div>
            <button type="button" class="text-link" data-action="copyMessage" data-id="${esc(p.id)}" data-print-hide>Copy as a message</button></div>
          ${p.data.phone || p.data.email ? `<p class="planner-meta">${telLink(p.data.phone)}${mailLink(p.data.email)}</p>` : ''}
          ${mine.length ? `<ul class="planner-list planner-list--compact">${mine.map((j) => jobRow(j, { showPeople: false })).join('')}</ul>` : '<p class="planner-muted">No jobs yet.</p>'}
          ${events.length ? `<p class="planner-meta"><strong>Run sheet:</strong> ${events.map((e) => esc(`${e.data.time ? formatTime(e.data.time) : ''} ${e.data.title}`.trim())).join('; ')}</p>` : ''}
        </article>`;
      }).join('');
      const loose = jobs.filter((j) => !j.data.done && !(j.data.people || []).length).sort(byPhase);
      body = `<div class="planner-cards">${cards}</div>${loose.length ? section('Needs someone', `<ul class="planner-list">${loose.map((j) => jobRow(j)).join('')}</ul>`, { count: loose.length }) : ''}`;
    } else {
      body = JOB_PHASES.map((phase) => {
        const list = jobs.filter((j) => (j.data.phase || 'setup') === phase.value).sort(byPhase);
        return list.length ? section(phase.label, `<ul class="planner-list">${list.map((j) => jobRow(j)).join('')}</ul>`, { count: list.length }) : '';
      }).join('');
    }
    return peopleStrip + toolbar + body;
  },
  actions: {
    addPerson: (el, event, ctx) => editPerson(null, ctx),
    editPerson: (el, event, ctx) => editPerson(item(el.dataset.id), ctx),
    addJob: () => editJob(null),
    editJob: (el) => editJob(item(el.dataset.id)),
    toggle: (el) => quick(el.dataset.id, { done: el.checked }),
    starter: () => addStarter(STARTER_JOBS, 'jobs'),
    async addParty(el, event, ctx) {
      const list = partyToAdd(ctx);
      await addMany(list.map((g) => ({ kind: 'person', data: { name: g.name, role: ROLE_LABELS[g.type], guest_id: g.id } })));
      toast(`Added ${plural(list.length, 'person', 'people')} from the wedding party.`);
    },
    mode(el, event, ctx) {
      ui.mode = el.dataset.value;
      ctx.render();
    },
    async copyMessage(el) {
      const person = item(el.dataset.id);
      if (!person) return;
      toast(await copyText(message(person)) ? `Copied ${person.data.name}’s jobs. Paste them into a message.` : 'Couldn’t copy on this device.');
    },
    print: () => window.print(),
  },
};

