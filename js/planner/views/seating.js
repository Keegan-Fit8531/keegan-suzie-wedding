// Seating: tables, and who sits where, from the guests who've said they're coming (live from the Guests tab).

import { state, items, item, save, seat, addMany, remove, restore, quick } from '../store.js';
import { esc, plural, ROLE_LABELS } from '../util.js';
import { openForm, toast } from '../ui.js';
import { empty, section, chips, matches, tag } from './common.js';

const ui = { mode: 'list', picked: new Set(), q: '', pending: false };
const SHAPES = [{ value: 'round', label: 'Round' }, { value: 'long', label: 'Long' }];

const tableFields = () => [
  { name: 'name', label: 'Table name', required: true, max: 60, placeholder: 'e.g. Table 1, or Kauri' },
  { name: 'seats', label: 'Seats', type: 'number', half: true, min: 1, maxValue: 60 },
  { name: 'shape', label: 'Shape', type: 'select', half: true, options: SHAPES },
  { name: 'notes', label: 'Notes', type: 'textarea', rows: 3, max: 1000 },
];

async function deleteTable(table) {
  const guests = table.data.guests || [];
  if (guests.length) await seat(guests, null);
  await remove(table.id);
  toast(`${table.data.name || 'Table'} deleted.${guests.length ? ` ${plural(guests.length, 'guest')} back in To seat.` : ''}`, {
    action: 'Undo',
    onAction: async () => {
      await restore(table.id);
      if (guests.length) await seat(guests, table.id);
    },
  });
  return true;
}

function editTable(table) {
  return openForm({
    title: table ? 'Edit table' : 'New table',
    fields: tableFields(),
    values: table ? table.data : { name: `Table ${items('table').length + 1}`, seats: 8, shape: 'round' },
    submitLabel: table ? 'Save table' : 'Add table',
    onSubmit: (v, { force }) => save('table', { ...v, seats: v.seats || 8 }, { id: table?.id, base: force ? null : table?.updated_at }),
    onDelete: table ? () => deleteTable(table) : null,
  });
}

function addSeveral() {
  return openForm({
    title: 'Add several tables',
    fields: [
      { name: 'count', label: 'How many tables', type: 'number', required: true, half: true, min: 1, maxValue: 60 },
      { name: 'seats', label: 'Seats at each', type: 'number', required: true, half: true, min: 1, maxValue: 60 },
      { name: 'shape', label: 'Shape', type: 'select', half: true, options: SHAPES },
    ],
    values: { count: 6, seats: 8, shape: 'round' },
    submitLabel: 'Add tables',
    onSubmit: async (v) => {
      const start = items('table').length;
      const count = Math.min(60, Math.max(1, Math.round(v.count)));
      await addMany(Array.from({ length: count }, (_, n) => ({ kind: 'table', data: { name: `Table ${start + n + 1}`, seats: v.seats, shape: v.shape, guests: [] } })));
      toast(`Added ${plural(count, 'table')}.`);
    },
  });
}

function seating(ctx) {
  const guests = ctx.guests();
  const byId = new Map(guests.map((g) => [g.id, g]));
  const tables = items('table');
  const seatOf = new Map();
  tables.forEach((t) => (t.data.guests || []).forEach((id) => { if (!seatOf.has(id)) seatOf.set(id, t.id); }));
  const coming = guests.filter((g) => g.coming === true || (ui.pending && g.coming === null));
  const toSeat = coming.filter((g) => !seatOf.has(g.id));
  const problems = state.dashboard ? [...seatOf.keys()].filter((id) => !byId.has(id) || byId.get(id).coming === false) : [];
  return { guests, byId, tables, seatOf, coming, toSeat, problems };
}

const guestTags = (g) => [
  g.type === 'child' || g.type === 'infant' ? tag(g.type === 'infant' ? 'Baby' : 'Kid') : '',
  ROLE_LABELS[g.type] ? tag(ROLE_LABELS[g.type]) : '',
  g.coming === null ? tag('No reply yet', 'wait') : '',
].join('');

function guestColumn(data) {
  const shown = data.toSeat.filter((g) => matches(ui.q, g.name, g.partyTitle));
  const parties = [...new Set(shown.map((g) => g.party))];
  const tableOptions = data.tables.map((t) => `<option value="${esc(t.id)}">${esc(t.data.name)} (${(t.data.guests || []).length}/${t.data.seats || 8})</option>`).join('');
  const bar = ui.picked.size ? `
    <div class="planner-pickbar" role="region" aria-label="Seat the guests you picked">
      <span>${plural(ui.picked.size, 'guest')} picked</span>
      ${data.tables.length ? `<label><span class="visually-hidden">Table</span><select data-pick-table>${tableOptions}</select></label>
      <button type="button" class="host-action host-action--primary" data-action="seatPicked">Seat them</button>` : '<span>Add a table first.</span>'}
      <button type="button" class="text-link" data-action="clearPicked">Clear</button>
    </div>` : '';
  const list = parties.map((party) => {
    const people = shown.filter((g) => g.party === party);
    const head = people.length > 1 || people[0].partyTitle !== people[0].name || people[0].dietary;
    return `<div class="planner-party">
      ${head ? `<div class="planner-party__head"><strong>${esc(people[0].partyTitle)}</strong>${people.length > 1 ? `<button type="button" class="text-link" data-action="pickParty" data-party="${esc(party)}">Pick all ${people.length}</button>` : ''}</div>` : ''}
      ${people[0].dietary ? `<p class="planner-diet">Dietary: ${esc(people[0].dietary)}</p>` : ''}
      <ul>${people.map((g) => `<li><label class="planner-guest" draggable="true" data-guest="${esc(g.id)}">
        <input type="checkbox" data-change="pick" data-id="${esc(g.id)}" data-focus="pick-${esc(g.id)}" ${ui.picked.has(g.id) ? 'checked' : ''} />
        <span>${esc(g.name)}</span>${guestTags(g)}</label></li>`).join('')}</ul>
    </div>`;
  }).join('');
  return section('To seat', `
    <label class="planner-search"><span class="visually-hidden">Find a guest</span><input type="search" placeholder="Find a guest" data-input="search" data-keep="seat-q" data-focus="seat-q" /></label>
    ${bar}
    <div class="planner-guests" data-drop-unseat>${list || `<p class="planner-muted">${data.toSeat.length ? 'No one matches.' : data.coming.length ? 'Everyone who’s coming has a seat.' : 'No one has said they’re coming yet.'}</p>`}</div>`, { count: data.toSeat.length });
}

function tableCard(t, data) {
  const ids = t.data.guests || [];
  const seats = t.data.seats || 8;
  const people = ids.map((id) => data.byId.get(id) || { id, name: 'Someone no longer on the guest list', gone: true });
  const diets = [...new Map(people.filter((g) => g.dietary).map((g) => [g.party, `${g.dietary} (${g.partyTitle})`])).values()];
  return `
    <article class="planner-card planner-table${ids.length > seats ? ' is-over' : ''}" data-table="${esc(t.id)}">
      <div class="planner-card__top">
        <h3><button type="button" class="planner-row__title" data-action="editTable" data-id="${esc(t.id)}">${esc(t.data.name || 'Table')}</button></h3>
        <span class="planner-seats" title="${ids.length > seats ? 'More people than seats' : ''}">${ids.length} of ${seats}</span>
      </div>
      ${people.length ? `<ol class="planner-seated">${people.map((g) => `
        <li draggable="true" data-guest="${esc(g.id)}"${g.gone || g.coming === false ? ' class="is-problem"' : ''}><span>${esc(g.name)}</span>${g.gone ? '' : guestTags(g)}
          <button type="button" class="planner-x" data-action="unseat" data-id="${esc(g.id)}" aria-label="Take ${esc(g.name)} off ${esc(t.data.name)}" data-print-hide>×</button></li>`).join('')}</ol>`
        : '<p class="planner-muted" data-print-hide>No one yet. Drag guests here, or pick them and choose this table.</p>'}
      ${diets.length ? `<p class="planner-notes planner-diet-notes"><strong>Dietary:</strong> ${esc(diets.join('; '))}</p>` : ''}
      ${t.data.notes ? `<p class="planner-notes">${esc(t.data.notes)}</p>` : ''}
      ${ui.picked.size ? `<button type="button" class="host-action" data-action="seatHere" data-id="${esc(t.id)}" data-print-hide>Seat ${plural(ui.picked.size, 'picked guest')} here</button>` : ''}
    </article>`;
}

function floorPlan(data) {
  const cols = Math.max(3, Math.ceil(Math.sqrt(data.tables.length || 1)));
  return `<div class="planner-floor" data-floor>${data.tables.map((t, n) => {
    const x = Number.isFinite(t.data.x) ? t.data.x : 12 + (n % cols) * (76 / Math.max(1, cols - 1));
    const y = Number.isFinite(t.data.y) ? t.data.y : 14 + Math.floor(n / cols) * 22;
    const count = (t.data.guests || []).length;
    return `<button type="button" class="planner-floor__table planner-floor__table--${esc(t.data.shape || 'round')}${count > (t.data.seats || 8) ? ' is-over' : ''}"
      style="left:${x}%;top:${y}%" data-floor-table="${esc(t.id)}" data-focus="floor-${esc(t.id)}"
      aria-label="${esc(t.data.name)}, ${count} of ${t.data.seats || 8}. Drag, or use the arrow keys, to move it.">
      <strong>${esc(t.data.name)}</strong><span>${count}/${t.data.seats || 8}</span></button>`;
  }).join('')}</div>
  <p class="planner-muted" data-print-hide>Drag the tables to match the room. The list view shows who’s at each.</p>`;
}

export const seatingSummary = (ctx) => {
  const data = seating(ctx);
  return { coming: data.coming.length, seated: data.coming.length - data.toSeat.length, tables: data.tables.length };
};

export default {
  id: 'seating',
  label: 'Seating',
  title: 'Seating plan',
  render(ctx) {
    const data = seating(ctx);
    if (!state.dashboard) return empty('The guest list hasn’t loaded yet.');
    const seats = data.tables.reduce((s, t) => s + (t.data.seats || 8), 0);
    const stats = `<div class="host-stats planner-stats">
      <article><strong>${data.coming.length}</strong><span>${ui.pending ? 'Coming or not replied' : 'Coming'}</span></article>
      <article><strong>${data.coming.length - data.toSeat.length}</strong><span>Seated</span></article>
      <article><strong>${data.toSeat.length}</strong><span>To seat</span></article>
      <article><strong>${seats}</strong><span>Seats at ${plural(data.tables.length, 'table')}</span></article></div>`;
    const problems = data.problems.length ? `<p class="planner-callout planner-callout--warn">${plural(data.problems.length, 'person', 'people')} at a table ${data.problems.length === 1 ? 'isn’t' : 'aren’t'} coming any more: ${data.problems.map((id) => esc(data.byId.get(id)?.name || 'someone removed from the guest list')).join(', ')}.
      <button type="button" class="text-link" data-action="clearProblems">Take them off</button></p>` : '';
    const toolbar = `<div class="planner-toolbar" data-print-hide>
      <button type="button" class="host-action host-action--primary" data-action="addTable">Add a table</button>
      <button type="button" class="host-action" data-action="addSeveral">Add several</button>
      ${chips('mode', ui.mode, [{ value: 'list', label: 'Who sits where' }, { value: 'plan', label: 'Floor plan' }], 'View')}
      <label class="planner-check"><input type="checkbox" data-change="pending" ${ui.pending ? 'checked' : ''} /> Include guests who haven’t replied</label>
      <button type="button" class="host-action" data-action="print">Print</button>
    </div>`;
    if (!data.tables.length) {
      return stats + toolbar + empty(`${plural(data.coming.length, 'guest')} ${data.coming.length === 1 ? 'is' : 'are'} coming so far. Add your tables, then seat everyone: pick guests and choose a table, or drag them across.`);
    }
    if (ui.mode === 'plan') return stats + problems + toolbar + floorPlan(data);
    return `${stats}${problems}${toolbar}
      <div class="planner-seating">
        <div class="planner-seating__guests" data-print-hide>${guestColumn(data)}</div>
        <div class="planner-seating__tables">${section('Tables', `<div class="planner-cards planner-cards--tables">${data.tables.map((t) => tableCard(t, data)).join('')}</div>`, { count: data.tables.length })}</div>
      </div>`;
  },
  after(root) {
    // Drag a guest (or everyone picked, if they're one of them) onto a table, or back to To seat.
    root.querySelectorAll('[data-guest][draggable]').forEach((el) => el.addEventListener('dragstart', (event) => {
      const id = el.dataset.guest;
      const ids = ui.picked.has(id) ? [...ui.picked] : [id];
      event.dataTransfer.setData('text/plain', JSON.stringify(ids));
      event.dataTransfer.effectAllowed = 'move';
    }));
    const drop = (target, handler) => {
      target.addEventListener('dragover', (event) => {
        event.preventDefault();
        target.classList.add('is-over-drop');
      });
      target.addEventListener('dragleave', () => target.classList.remove('is-over-drop'));
      target.addEventListener('drop', (event) => {
        event.preventDefault();
        target.classList.remove('is-over-drop');
        let ids = [];
        try { ids = JSON.parse(event.dataTransfer.getData('text/plain')); } catch { return; }
        if (Array.isArray(ids) && ids.length) handler(ids).catch((error) => toast(error.message, { error: true }));
      });
    };
    root.querySelectorAll('[data-table]').forEach((card) => drop(card, async (ids) => {
      await seat(ids, card.dataset.table);
      ids.forEach((id) => ui.picked.delete(id));
    }));
    const back = root.querySelector('[data-drop-unseat]');
    if (back) drop(back, (ids) => seat(ids, null));

    // Floor plan: drag tables about.
    const floor = root.querySelector('[data-floor]');
    floor?.querySelectorAll('[data-floor-table]').forEach((el) => {
      const at = (event) => {
        const rect = floor.getBoundingClientRect();
        const clamp = (n) => Math.min(96, Math.max(4, Math.round(n * 10) / 10));
        return { x: clamp(((event.clientX - rect.left) / rect.width) * 100), y: clamp(((event.clientY - rect.top) / rect.height) * 100) };
      };
      let start = null;
      let moved = false;
      el.addEventListener('pointerdown', (event) => {
        start = { x: event.clientX, y: event.clientY };
        moved = false;
        el.setPointerCapture(event.pointerId);
      });
      el.addEventListener('pointermove', (event) => {
        if (!start || (!moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5)) return;
        moved = true;
        el.classList.add('is-dragging');
        const p = at(event);
        el.style.left = `${p.x}%`;
        el.style.top = `${p.y}%`;
      });
      el.addEventListener('pointerup', (event) => {
        if (!start) return;
        start = null;
        el.classList.remove('is-dragging');
        if (moved) quick(el.dataset.floorTable, at(event)).catch((error) => toast(error.message, { error: true }));
        else editTable(item(el.dataset.floorTable));
      });
      el.addEventListener('pointercancel', () => { start = null; el.classList.remove('is-dragging'); });
      let timer;
      el.addEventListener('keydown', (event) => {
        const step = event.shiftKey ? 5 : 1;
        const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
        if (!move) return;
        event.preventDefault();
        const x = Math.min(96, Math.max(4, parseFloat(el.style.left) + move[0]));
        const y = Math.min(96, Math.max(4, parseFloat(el.style.top) + move[1]));
        el.style.left = `${x}%`;
        el.style.top = `${y}%`;
        clearTimeout(timer);
        timer = setTimeout(() => quick(el.dataset.floorTable, { x, y }).catch((error) => toast(error.message, { error: true })), 700);
      });
    });
  },
  actions: {
    addTable: () => editTable(null),
    addSeveral: () => addSeveral(),
    editTable: (el) => editTable(item(el.dataset.id)),
    mode(el, event, ctx) {
      ui.mode = el.dataset.value;
      ctx.render();
    },
    pending(el, event, ctx) {
      ui.pending = el.checked;
      ctx.render();
    },
    search(el, event, ctx) {
      ui.q = el.value;
      ctx.render();
    },
    pick(el, event, ctx) {
      if (el.checked) ui.picked.add(el.dataset.id);
      else ui.picked.delete(el.dataset.id);
      ctx.render();
    },
    pickParty(el, event, ctx) {
      seating(ctx).toSeat.filter((g) => g.party === el.dataset.party).forEach((g) => ui.picked.add(g.id));
      ctx.render();
    },
    clearPicked(el, event, ctx) {
      ui.picked.clear();
      ctx.render();
    },
    async seatPicked(el) {
      const table = el.closest('.planner-pickbar').querySelector('[data-pick-table]').value;
      await seatPicked(table);
    },
    seatHere: (el) => seatPicked(el.dataset.id),
    unseat: (el) => seat([el.dataset.id], null),
    async clearProblems(el, event, ctx) {
      await seat(seating(ctx).problems, null);
      toast('Taken off their tables.');
    },
    print: () => window.print(),
  },
};

async function seatPicked(tableId) {
  const ids = [...ui.picked];
  if (!ids.length || !tableId) return;
  await seat(ids, tableId);
  ui.picked.clear();
  const t = item(tableId);
  const count = (t?.data.guests || []).length;
  const seats = t?.data.seats || 8;
  toast(`Seated ${plural(ids.length, 'guest')} at ${t?.data.name || 'the table'}.${count > seats ? ` It has ${count} people for ${seats} seats.` : ''}`);
}
