// Decor: each area of the venue (the look, how to set it up, what goes there), and a map of where they are.

import { state, items, item, save, quick, setting } from '../store.js';
import { esc } from '../util.js';
import { openForm, toast } from '../ui.js';
import { zoneOptions, personName, labelOf, JOB_PHASES } from '../kinds.js';
import { STARTER_ZONES } from '../templates.js';
import { removeWithUndo, addStarter, linkOut, empty, section } from './common.js';
import { itemRow, itemActions, editItem } from './shopping.js';

const MAPS = [
  { value: 'images/venue/camp-aerial.jpg', label: 'Aerial photo of the camp' },
  { value: 'none', label: 'Plain (draw your own layout)' },
];
const DECOR_CATEGORIES = new Set(['Decor', 'Ceremony', 'Reception', 'Tableware', 'Signs', 'Lighting', 'Favours', 'Kids']);
const ui = { placing: null };

const fields = () => [
  { name: 'name', label: 'Area', required: true, max: 80, placeholder: 'e.g. Ceremony arch' },
  { name: 'look', label: 'The look', type: 'textarea', rows: 3, max: 2000, hint: 'Colours, style, what goes here.' },
  { name: 'setup', label: 'Setting it up', type: 'textarea', rows: 3, max: 2000, hint: 'Steps, what’s needed, when it has to be done.' },
  { name: 'photo', label: 'Inspiration link', type: 'url', max: 500, hint: 'A photo or a Pinterest board.' },
];

export function editZone(zone) {
  return openForm({
    title: zone ? 'Edit area' : 'New area',
    fields: fields(),
    values: zone ? zone.data : {},
    submitLabel: zone ? 'Save area' : 'Add area',
    onSubmit: (v, { force }) => save('zone', v, { id: zone?.id, base: force ? null : zone?.updated_at }),
    onDelete: zone ? () => removeWithUndo(zone, 'Area') : null,
  });
}

const placed = (z) => Number.isFinite(z.data.x) && Number.isFinite(z.data.y);
const clamp = (n) => Math.min(100, Math.max(0, Math.round(n * 10) / 10));

function mapMarkup(zones) {
  const image = state.settings.decor_map?.image || MAPS[0].value;
  const placing = ui.placing ? item(ui.placing) : null;
  const pins = zones.map((z, n) => (placed(z) ? `
    <button type="button" class="planner-pin" style="left:${z.data.x}%;top:${z.data.y}%" data-pin="${esc(z.id)}" data-focus="pin-${esc(z.id)}"
      aria-label="${esc(z.data.name)}, area ${n + 1}. Drag, or use the arrow keys, to move it.">${n + 1}<span class="planner-pin__label">${esc(z.data.name)}</span></button>` : '')).join('');
  const unplaced = zones.map((z, n) => ({ z, n })).filter(({ z }) => !placed(z));
  return `
    <div class="planner-map-wrap">
      ${placing ? `<p class="planner-callout" role="status">Tap the map where “${esc(placing.data.name)}” goes. <button type="button" class="text-link" data-action="cancelPlace">Cancel</button></p>` : ''}
      <div class="planner-map${placing ? ' is-placing' : ''}${image === 'none' ? ' planner-map--plain' : ''}" data-map>
        ${image === 'none' ? '' : `<img src="${esc(image)}" alt="Aerial photo of Hunua Falls Camp" draggable="false" />`}
        ${pins}
      </div>
      ${unplaced.length ? `<p class="planner-unplaced" data-print-hide>Not on the map yet: ${unplaced.map(({ z, n }) => `<button type="button" class="planner-chip" data-action="place" data-id="${esc(z.id)}">${n + 1}. ${esc(z.data.name)}</button>`).join('')}</p>` : ''}
      <label class="planner-select" data-print-hide><span>Map</span>
        <select data-change="mapImage">${MAPS.map((m) => `<option value="${esc(m.value)}" ${m.value === image ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
      </label>
    </div>`;
}

function zoneCard(z, n) {
  const d = z.data;
  const things = items('item').filter((i) => i.data.zone === z.id);
  const jobs = items('job').filter((j) => j.data.zone === z.id);
  return `
    <article class="planner-card planner-zone" id="zone-${esc(z.id)}">
      <div class="planner-card__top">
        <h3><span class="planner-pin planner-pin--static" aria-hidden="true">${n + 1}</span>
          <button type="button" class="planner-row__title" data-action="editZone" data-id="${esc(z.id)}">${esc(d.name || 'Untitled area')}</button></h3>
        ${placed(z) ? '' : `<button type="button" class="text-link" data-action="place" data-id="${esc(z.id)}" data-print-hide>Place on map</button>`}
      </div>
      ${d.look ? `<p class="planner-notes"><strong>The look:</strong> ${esc(d.look)}</p>` : ''}
      ${d.setup ? `<p class="planner-notes"><strong>Setting up:</strong> ${esc(d.setup)}</p>` : ''}
      ${d.photo ? `<p class="planner-meta">${linkOut(d.photo, 'Inspiration')}</p>` : ''}
      ${things.length ? `<ul class="planner-list planner-list--compact">${things.map((i) => itemRow(i, { showZone: false })).join('')}</ul>` : ''}
      ${jobs.length ? `<p class="planner-meta"><strong>Jobs here:</strong> ${jobs.map((j) => `${esc(j.data.title)} (${esc((j.data.people || []).map(personName).filter(Boolean).join(', ') || labelOf(JOB_PHASES, j.data.phase) || 'no one yet')})`).join('; ')}</p>` : ''}
      <div class="planner-card__actions" data-print-hide><button type="button" class="text-link" data-action="addItem" data-id="${esc(z.id)}">Add something for here</button></div>
    </article>`;
}

export default {
  id: 'decor',
  label: 'Decor',
  title: 'Decor plan',
  render() {
    const zones = items('zone');
    const add = '<button type="button" class="host-action host-action--primary" data-action="addZone">Add an area</button>';
    if (!zones.length) {
      return empty('Split the venue into areas, like the ceremony arch, the bar and the tables. Give each its look and setup notes, put it on the map, and add what goes there from the shopping list.',
        `${add}<button type="button" class="host-action" data-action="starter">Add suggested areas (${STARTER_ZONES.length})</button>`);
    }
    const loose = items('item').filter((i) => !i.data.zone && DECOR_CATEGORIES.has(i.data.category || ''));
    const looseList = loose.length ? section('Not given a place yet', `<ul class="planner-list">${loose.map((i) => `
      <li class="planner-row"><div class="planner-row__body"><button type="button" class="planner-row__title" data-action="editItem" data-id="${esc(i.id)}">${esc(i.data.name)}</button></div>
        <label class="planner-select"><span class="visually-hidden">Where ${esc(i.data.name)} goes</span>
        <select data-change="setZone" data-id="${esc(i.id)}">${zoneOptions('Choose an area').map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select></label></li>`).join('')}</ul>`, { count: loose.length }) : '';
    return `
      <div class="planner-decor">
        <div class="planner-decor__map">${section('Venue map', mapMarkup(zones))}</div>
        <div class="planner-decor__areas">
          ${section('Areas', `<div class="planner-cards planner-cards--single">${zones.map(zoneCard).join('')}</div>`, { count: zones.length, actions: add })}
          ${looseList}
        </div>
      </div>`;
  },
  after(root) {
    const map = root.querySelector('[data-map]');
    if (!map) return;
    const at = (event) => {
      const rect = map.getBoundingClientRect();
      return { x: clamp(((event.clientX - rect.left) / rect.width) * 100), y: clamp(((event.clientY - rect.top) / rect.height) * 100) };
    };
    map.addEventListener('click', (event) => {
      if (!ui.placing || event.target.closest('[data-pin]')) return;
      const id = ui.placing;
      ui.placing = null;
      quick(id, at(event)).catch((error) => toast(error.message, { error: true }));
    });
    map.querySelectorAll('[data-pin]').forEach((pin) => {
      let start = null;
      let moved = false;
      pin.addEventListener('pointerdown', (event) => {
        if (event.button > 0) return;
        start = { x: event.clientX, y: event.clientY };
        moved = false;
        pin.setPointerCapture(event.pointerId);
      });
      pin.addEventListener('pointermove', (event) => {
        if (!start) return;
        if (!moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5) return;
        moved = true;
        pin.classList.add('is-dragging');
        const p = at(event);
        pin.style.left = `${p.x}%`;
        pin.style.top = `${p.y}%`;
      });
      const end = (event) => {
        if (!start) return;
        start = null;
        pin.classList.remove('is-dragging');
        if (moved) quick(pin.dataset.pin, at(event)).catch((error) => toast(error.message, { error: true }));
        else document.getElementById(`zone-${pin.dataset.pin}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };
      pin.addEventListener('pointerup', end);
      pin.addEventListener('pointercancel', () => { start = null; pin.classList.remove('is-dragging'); });
      let timer;
      pin.addEventListener('keydown', (event) => {
        const step = event.shiftKey ? 5 : 1;
        const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
        if (!move) return;
        event.preventDefault();
        const x = clamp(parseFloat(pin.style.left) + move[0]);
        const y = clamp(parseFloat(pin.style.top) + move[1]);
        pin.style.left = `${x}%`;
        pin.style.top = `${y}%`;
        clearTimeout(timer);
        timer = setTimeout(() => quick(pin.dataset.pin, { x, y }).catch((error) => toast(error.message, { error: true })), 700);
      });
    });
  },
  actions: {
    ...itemActions,
    addZone: () => editZone(null),
    editZone: (el) => editZone(item(el.dataset.id)),
    starter: () => addStarter(STARTER_ZONES, 'areas'),
    addItem: (el) => editItem(null, { zone: el.dataset.id, category: 'Decor' }),
    setZone: (el) => (el.value ? quick(el.dataset.id, { zone: el.value }) : undefined),
    place(el, event, ctx) {
      ui.placing = el.dataset.id;
      ctx.render();
      document.querySelector('[data-map]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
    cancelPlace(el, event, ctx) {
      ui.placing = null;
      ctx.render();
    },
    mapImage: (el) => setting('decor_map', { image: el.value }),
  },
};
