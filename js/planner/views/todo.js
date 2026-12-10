// To do: every task, grouped by when it's due, with who's doing it.

import { items, item, save, quick } from '../store.js';
import { esc, dueLabel, dueState, daysUntil, isISODate, todayISO } from '../util.js';
import { openForm, toast } from '../ui.js';
import { TASK_AREAS, whoList, supplierOptions } from '../kinds.js';
import { STARTER_TASKS } from '../templates.js';
import { removeWithUndo, addStarter, tag, linkOut, matches, chips, empty, tick, section, box } from './common.js';

const ui = { show: 'open', who: '', q: '' };

const fields = () => [
  { name: 'title', label: 'What needs doing', required: true, max: 160 },
  { name: 'due', label: 'Due by', type: 'date', half: true },
  { name: 'who', label: 'Who’s doing it', list: whoList(), half: true, max: 60 },
  { name: 'area', label: 'Area', list: TASK_AREAS, half: true, max: 40 },
  { name: 'supplier', label: 'About a booking', type: 'select', options: supplierOptions(), half: true },
  { name: 'link', label: 'Link', type: 'url', max: 500 },
  { name: 'notes', label: 'Notes', type: 'textarea', max: 4000 },
  { name: 'done', label: 'Done', type: 'checkbox' },
];

export function editTask(task, preset = {}) {
  return openForm({
    title: task ? 'Edit task' : 'New task',
    fields: fields(),
    values: task ? task.data : preset,
    submitLabel: task ? 'Save task' : 'Add task',
    onSubmit: async (v, { force }) => {
      const doneAt = v.done ? (task?.data.done_at || todayISO()) : null;
      await save('task', { ...v, done_at: doneAt }, { id: task?.id, base: force ? null : task?.updated_at });
    },
    onDelete: task ? () => removeWithUndo(task, 'Task') : null,
  });
}

export async function toggleTask(id, done) {
  await quick(id, { done, done_at: done ? todayISO() : null });
}

// Overdue, this week, then a group for each month, then anything with no date.
function groupOf(task) {
  const due = task.data.due;
  if (!isISODate(due)) return { id: 'none', label: 'No date', order: '9999' };
  const days = daysUntil(due);
  if (days < 0) return { id: 'overdue', label: 'Overdue', order: '0000' };
  if (days <= 7) return { id: 'week', label: 'This week', order: '0001' };
  const month = due.slice(0, 7);
  const name = new Date(`${month}-15T12:00:00`).toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' });
  return { id: month, label: month === todayISO().slice(0, 7) ? `Rest of ${name}` : name, order: month };
}

export function taskRow(task) {
  const d = task.data;
  const state = dueState(d.due, d.done);
  const supplier = d.supplier ? item(d.supplier) : null;
  const meta = [
    d.due ? `<span class="planner-due${state ? ` planner-due--${state}` : ''}">${esc(dueLabel(d.due, { done: d.done }))}</span>` : '',
    d.who ? `<span>${esc(d.who)}</span>` : '',
    d.area ? tag(d.area) : '',
    supplier ? `<a class="planner-link" href="#planner/bookings">${esc(supplier.data.name || supplier.data.service || 'Booking')}</a>` : '',
    d.link ? linkOut(d.link) : '',
  ].filter(Boolean).join('');
  return `
    <li class="planner-row${d.done ? ' is-done' : ''}">
      ${tick(task.id, d.done, `Done: ${d.title}`)}
      <div class="planner-row__body">
        <button type="button" class="planner-row__title" data-action="edit" data-id="${esc(task.id)}">${esc(d.title || 'Untitled task')}</button>
        ${meta ? `<p class="planner-meta">${meta}</p>` : ''}
        ${d.notes ? `<p class="planner-notes">${esc(d.notes)}</p>` : ''}
      </div>
    </li>`;
}

const sortDue = (a, b) => (a.data.due || '9999').localeCompare(b.data.due || '9999') || (a.created_at < b.created_at ? -1 : 1);

export default {
  id: 'todo',
  label: 'To do',
  title: 'To do',
  render() {
    const all = items('task');
    const quickAdd = `
      <form class="planner-quick" data-submit="quickAdd" data-print-hide>
        <label class="visually-hidden" for="todo-new">New task</label>
        <input id="todo-new" name="title" placeholder="Add a task…" maxlength="160" autocomplete="off" data-keep="todo-new" data-focus="todo-new" />
        <label class="visually-hidden" for="todo-due">Due by</label>
        <input id="todo-due" name="due" type="date" data-keep="todo-due" data-focus="todo-due" />
        <button class="host-action host-action--primary" type="submit">Add</button>
      </form>`;
    if (!all.length) {
      return quickAdd + empty('No tasks yet. Start from a checklist of the usual jobs for the last few months, then make it yours.',
        `<button class="host-action host-action--primary" type="button" data-action="starter">Add the starter checklist (${STARTER_TASKS.length})</button>`);
    }
    const whoValues = [...new Set([...whoList(), ...all.map((t) => t.data.who).filter(Boolean)])];
    const shown = all.filter((t) => (ui.who ? t.data.who === ui.who : true) && matches(ui.q, t.data.title, t.data.notes, t.data.area, t.data.who));
    const open = shown.filter((t) => !t.data.done).sort(sortDue);
    const done = shown.filter((t) => t.data.done).sort((a, b) => String(b.data.done_at || '').localeCompare(String(a.data.done_at || '')));
    const filters = `
      <div class="planner-filters" data-print-hide>
        ${chips('show', ui.show, [
          { value: 'open', label: 'To do', count: open.length },
          { value: 'done', label: 'Done', count: done.length },
          { value: 'all', label: 'All' },
        ], 'Show')}
        <label class="planner-select"><span>Who</span>
          <select data-change="who" data-focus="todo-who"><option value="">Everyone</option>${whoValues.map((w) => `<option ${w === ui.who ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select>
        </label>
        <label class="planner-search"><span class="visually-hidden">Search tasks</span>
          <input type="search" placeholder="Search tasks" data-input="search" data-keep="todo-q" data-focus="todo-q" />
        </label>
      </div>`;
    let body = '';
    if (ui.show !== 'done') {
      const groups = new Map();
      open.forEach((t) => {
        const g = groupOf(t);
        if (!groups.has(g.id)) groups.set(g.id, { ...g, list: [] });
        groups.get(g.id).list.push(t);
      });
      body += [...groups.values()].sort((a, b) => a.order.localeCompare(b.order))
        .map((g) => section(g.label, `<ul class="planner-list">${g.list.map(taskRow).join('')}</ul>`, { count: g.list.length, id: `todo-${g.id}` })).join('');
      if (!open.length) body += empty(ui.q || ui.who ? 'No tasks match.' : 'Everything’s done. Nice work!');
    }
    if (ui.show !== 'open' && done.length) {
      body += section('Done', `<ul class="planner-list">${done.map(taskRow).join('')}</ul>`, { count: done.length });
    } else if (ui.show === 'done') body += empty('Nothing ticked off yet.');
    return quickAdd + filters + body;
  },
  actions: {
    async quickAdd(form, event, ctx) {
      const title = box(form, 'title').value.trim();
      if (!title) return box(form, 'title').focus();
      const due = box(form, 'due').value || null;
      await save('task', { title, due, done: false });
      ctx.clearDraft('todo-new', 'todo-due');
      form.reset();
      toast(`Added “${title}”.`);
    },
    edit: (el) => editTask(item(el.dataset.id)),
    toggle: (el) => toggleTask(el.dataset.id, el.checked),
    show(el, event, ctx) {
      ui.show = el.dataset.value;
      ctx.render();
    },
    who(el, event, ctx) {
      ui.who = el.value;
      ctx.render();
    },
    search(el, event, ctx) {
      ui.q = el.value;
      ctx.render();
    },
    starter: () => addStarter(STARTER_TASKS, 'tasks'),
  },
};

export const taskSummary = () => {
  const open = items('task').filter((t) => !t.data.done);
  const overdue = open.filter((t) => isISODate(t.data.due) && daysUntil(t.data.due) < 0).length;
  const week = open.filter((t) => isISODate(t.data.due) && daysUntil(t.data.due) >= 0 && daysUntil(t.data.due) <= 7).length;
  const any = items('task').length;
  const text = overdue ? `${overdue} overdue` : week ? `${week} due this week` : !any ? 'No tasks yet' : open.length ? '' : 'All done';
  return { open: open.length, overdue, week, text };
};
