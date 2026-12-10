// Shopping: things to buy, hire, borrow or make, where they go, and who's getting them.

import { items, item, save, quick, costs } from '../store.js';
import { esc, money } from '../util.js';
import { openForm, toast } from '../ui.js';
import { ITEM_STATUS, ITEM_HOW, ITEM_CATEGORIES, labelOf, zoneOptions, zoneName, whoList } from '../kinds.js';
import { removeWithUndo, tag, linkOut, matches, chips, empty, tick, section, box } from './common.js';
import { openCostForm } from './budget.js';

const ui = { show: 'left', q: '' };

const fields = () => [
  { name: 'name', label: 'What', required: true, max: 120 },
  { name: 'qty', label: 'How many', type: 'number', half: true, min: 1 },
  { name: 'status', label: 'Where it’s at', type: 'select', options: ITEM_STATUS, half: true, default: 'buy' },
  { name: 'how', label: 'Buy, hire, borrow or make', type: 'select', options: ITEM_HOW, half: true, default: 'buy' },
  { name: 'category', label: 'Category', list: ITEM_CATEGORIES, half: true, max: 40 },
  { name: 'zone', label: 'Where it goes', type: 'select', options: zoneOptions(), half: true },
  { name: 'buyer', label: 'Who’s getting it', list: whoList(), half: true, max: 60 },
  { name: 'price', label: 'Cost (all of them)', type: 'money', half: true },
  { name: 'shop', label: 'Where from', half: true, max: 80 },
  { name: 'link', label: 'Link', type: 'url', max: 500 },
  { name: 'notes', label: 'Notes', type: 'textarea', max: 2000, hint: 'Colours, sizes, when it needs to go back if it’s hired or borrowed.' },
];

export function editItem(row, preset = {}) {
  return openForm({
    title: row ? 'Edit item' : 'New item',
    fields: fields(),
    values: row ? row.data : { status: 'buy', how: 'buy', ...preset },
    submitLabel: row ? 'Save item' : 'Add item',
    onSubmit: (v, { force }) => save('item', v, { id: row?.id, base: force ? null : row?.updated_at }),
    onDelete: row ? () => removeWithUndo(row, 'Item') : null,
  });
}

const STILL = new Set(['buy', 'ordered']);
export const shoppingSummary = () => {
  const all = items('item');
  const left = all.filter((i) => STILL.has(i.data.status || 'buy'));
  return { left: left.length, cost: left.reduce((s, i) => s + (i.data.price || 0), 0), have: all.filter((i) => i.data.status === 'have').length };
};

/** One line for an item, also used by the Decor page. */
export function itemRow(row, { showZone = true } = {}) {
  const d = row.data;
  const status = d.status || 'buy';
  const linked = costs().some((c) => c.extra.item === row.id && c.state !== 'delete');
  const meta = [
    status === 'ordered' || status === 'idea' ? tag(labelOf(ITEM_STATUS, status), status === 'idea' ? '' : 'wait') : '',
    d.how && d.how !== 'buy' ? tag(labelOf(ITEM_HOW, d.how)) : '',
    showZone && d.zone && zoneName(d.zone) ? `<a class="planner-link" href="#planner/decor">${esc(zoneName(d.zone))}</a>` : '',
    d.buyer ? `<span>${esc(d.buyer)}</span>` : '',
    d.shop || d.link ? (d.link ? linkOut(d.link, d.shop) : `<span>${esc(d.shop)}</span>`) : '',
    d.price != null ? `<span>${money(d.price)}</span>` : '',
    d.price != null && !linked ? `<button type="button" class="text-link" data-action="toBudget" data-id="${esc(row.id)}">Add to budget</button>` : '',
  ].filter(Boolean).join('');
  return `
    <li class="planner-row${status === 'have' ? ' is-done' : ''}">
      ${tick(row.id, status === 'have', `Got ${d.name}`, 'gotIt')}
      <div class="planner-row__body">
        <button type="button" class="planner-row__title" data-action="editItem" data-id="${esc(row.id)}">${esc(d.name || 'Untitled')}${d.qty > 1 ? ` <span class="planner-qty">× ${esc(d.qty)}</span>` : ''}</button>
        ${meta ? `<p class="planner-meta">${meta}</p>` : ''}
        ${d.notes ? `<p class="planner-notes">${esc(d.notes)}</p>` : ''}
      </div>
    </li>`;
}

/** The actions an item row needs, shared with the Decor page. */
export const itemActions = {
  editItem: (el) => editItem(item(el.dataset.id)),
  gotIt: (el) => quick(el.dataset.id, { status: el.checked ? 'have' : 'buy' }),
  toBudget(el) {
    const d = item(el.dataset.id)?.data || {};
    return openCostForm(null, { name: d.qty > 1 ? `${d.name} × ${d.qty}` : d.name, amount: d.price ?? null, category: d.category || 'Decor', item: el.dataset.id });
  },
};

export default {
  id: 'shopping',
  label: 'Shopping',
  title: 'Things to get',
  render() {
    const all = items('item');
    const quickAdd = `
      <form class="planner-quick" data-submit="quickAdd" data-print-hide>
        <label class="visually-hidden" for="shop-new">New item</label>
        <input id="shop-new" name="name" placeholder="Add something to get…" maxlength="120" autocomplete="off" data-keep="shop-new" data-focus="shop-new" />
        <label class="visually-hidden" for="shop-qty">How many</label>
        <input id="shop-qty" name="qty" type="number" min="1" max="100000" placeholder="Qty" data-keep="shop-qty" data-focus="shop-qty" />
        <button class="host-action host-action--primary" type="submit">Add</button>
      </form>`;
    if (!all.length) return quickAdd + empty('Nothing on the list yet. Add what you need to buy, hire, borrow or make. Give each one a place on the Decor page to see what goes where.');
    const s = shoppingSummary();
    const stats = `<div class="host-stats planner-stats">
      <article><strong>${s.left}</strong><span>Still to get</span></article>
      <article><strong>${money(s.cost)}</strong><span>About, for those</span></article>
      <article><strong>${s.have}</strong><span>Got</span></article></div>`;
    const counts = (test) => all.filter(test).length;
    const filters = `<div class="planner-filters" data-print-hide>
      ${chips('show', ui.show, [
        { value: 'left', label: 'Still to get', count: counts((i) => STILL.has(i.data.status || 'buy')) },
        { value: 'idea', label: 'Ideas', count: counts((i) => i.data.status === 'idea') },
        { value: 'have', label: 'Got', count: counts((i) => i.data.status === 'have') },
        { value: 'all', label: 'All' },
      ], 'Show')}
      <label class="planner-search"><span class="visually-hidden">Search</span><input type="search" placeholder="Search" data-input="search" data-keep="shop-q" data-focus="shop-q" /></label>
    </div>`;
    const shown = all.filter((i) => {
      const status = i.data.status || 'buy';
      const fits = ui.show === 'all' || (ui.show === 'left' ? STILL.has(status) : status === ui.show);
      return fits && matches(ui.q, i.data.name, i.data.notes, i.data.shop, i.data.category, i.data.buyer);
    });
    const groups = [...new Set(shown.map((i) => i.data.category || 'Other'))].sort((a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b));
    const body = groups.map((g) => {
      const list = shown.filter((i) => (i.data.category || 'Other') === g);
      return section(g, `<ul class="planner-list">${list.map((i) => itemRow(i)).join('')}</ul>`, { count: list.length });
    }).join('') || empty(ui.q ? 'Nothing matches.' : 'Nothing here.');
    return quickAdd + stats + filters + body;
  },
  actions: {
    ...itemActions,
    async quickAdd(form, event, ctx) {
      const name = box(form, 'name').value.trim();
      if (!name) return box(form, 'name').focus();
      const qty = Number(box(form, 'qty').value) || null;
      await save('item', { name, qty, status: 'buy', how: 'buy' });
      ctx.clearDraft('shop-new', 'shop-qty');
      form.reset();
      toast(`Added “${name}”.`);
      return undefined;
    },
    show(el, event, ctx) {
      ui.show = el.dataset.value;
      ctx.render();
    },
    search(el, event, ctx) {
      ui.q = el.value;
      ctx.render();
    },
  },
};
