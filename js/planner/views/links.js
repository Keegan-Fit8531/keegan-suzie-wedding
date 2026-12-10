// Links and notes: everything else worth keeping (inspiration, ideas, the things you keep looking up).

import { items, item, save } from '../store.js';
import { esc, hostOf, safeUrl } from '../util.js';
import { openForm, toast } from '../ui.js';
import { LINK_CATEGORIES } from '../kinds.js';
import { removeWithUndo, linkOut, matches, empty, section, box } from './common.js';

const ui = { q: '' };

function editLink(row, preset = {}) {
  return openForm({
    title: row ? 'Edit link' : 'New link',
    fields: [
      { name: 'url', label: 'Link', type: 'url', required: true, max: 1000, placeholder: 'https://' },
      { name: 'title', label: 'Name', max: 120, hint: 'Leave empty to show the website’s name.' },
      { name: 'category', label: 'Category', list: LINK_CATEGORIES, half: true, max: 40 },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 3, max: 2000 },
    ],
    values: row ? row.data : preset,
    submitLabel: row ? 'Save link' : 'Add link',
    onSubmit: (v, { force }) => {
      if (!safeUrl(v.url)) throw new Error('That doesn’t look like a web address.');
      return save('link', v, { id: row?.id, base: force ? null : row?.updated_at });
    },
    onDelete: row ? () => removeWithUndo(row, 'Link') : null,
  });
}

function editNote(row) {
  return openForm({
    title: row ? 'Edit note' : 'New note',
    fields: [
      { name: 'title', label: 'Title', required: true, max: 120 },
      { name: 'body', label: 'Note', type: 'textarea', rows: 10, max: 12000 },
      { name: 'pinned', label: 'Keep at the top', type: 'checkbox' },
    ],
    values: row ? row.data : {},
    submitLabel: row ? 'Save note' : 'Add note',
    onSubmit: (v, { force }) => save('note', v, { id: row?.id, base: force ? null : row?.updated_at }),
    onDelete: row ? () => removeWithUndo(row, 'Note') : null,
  });
}

export default {
  id: 'links',
  label: 'Links & notes',
  title: 'Links and notes',
  render() {
    const links = items('link').filter((l) => matches(ui.q, l.data.title, l.data.url, l.data.notes, l.data.category));
    const notes = items('note').filter((n) => matches(ui.q, n.data.title, n.data.body))
      .sort((a, b) => Number(Boolean(b.data.pinned)) - Number(Boolean(a.data.pinned)) || (a.updated_at < b.updated_at ? 1 : -1));
    const quickAdd = `
      <form class="planner-quick" data-submit="quickAdd" data-print-hide>
        <label class="visually-hidden" for="link-new">Paste a link</label>
        <input id="link-new" name="url" placeholder="Paste a link to keep…" inputmode="url" maxlength="1000" autocomplete="off" data-keep="link-new" data-focus="link-new" />
        <button class="host-action host-action--primary" type="submit">Add</button>
        <button class="host-action" type="button" data-action="addNote">New note</button>
      </form>
      ${items('link').length + items('note').length > 6 ? `<label class="planner-search" data-print-hide><span class="visually-hidden">Search links and notes</span>
        <input type="search" placeholder="Search links and notes" data-input="search" data-keep="links-q" data-focus="links-q" /></label>` : ''}`;
    if (!items('link').length && !items('note').length) {
      return quickAdd + empty('Keep the links you keep looking for (inspiration boards, quotes, the venue’s info pack, shops) and notes like ideas, speech drafts and packing lists.');
    }
    const groups = [...new Set(links.map((l) => l.data.category || 'Other'))].sort((a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b));
    const linkSections = groups.map((g) => section(g, `<ul class="planner-list">${links.filter((l) => (l.data.category || 'Other') === g).map((l) => `
      <li class="planner-row">
        <div class="planner-row__body">
          <p class="planner-link-title">${linkOut(l.data.url, l.data.title || hostOf(l.data.url))}</p>
          <p class="planner-meta"><span>${esc(hostOf(l.data.url))}</span><button type="button" class="text-link" data-action="editLink" data-id="${esc(l.id)}">Edit</button></p>
          ${l.data.notes ? `<p class="planner-notes">${esc(l.data.notes)}</p>` : ''}
        </div>
      </li>`).join('')}</ul>`, { count: links.filter((l) => (l.data.category || 'Other') === g).length })).join('');
    const noteSection = notes.length ? section('Notes', `<div class="planner-cards">${notes.map((n) => `
      <article class="planner-card planner-note${n.data.pinned ? ' is-pinned' : ''}">
        <h3><button type="button" class="planner-row__title" data-action="editNote" data-id="${esc(n.id)}">${esc(n.data.title)}</button></h3>
        ${n.data.body ? `<p class="planner-notes">${esc(n.data.body)}</p>` : ''}
      </article>`).join('')}</div>`, { count: notes.length }) : '';
    return quickAdd + noteSection + linkSections + (!links.length && !notes.length ? empty('Nothing matches.') : '');
  },
  actions: {
    async quickAdd(form, event, ctx) {
      const url = box(form, 'url').value.trim();
      if (!url) return box(form, 'url').focus();
      if (!safeUrl(url)) {
        toast('That doesn’t look like a web address.', { error: true });
        return undefined;
      }
      ctx.clearDraft('link-new');
      form.reset();
      return editLink(null, { url });
    },
    editLink: (el) => editLink(item(el.dataset.id)),
    addNote: () => editNote(null),
    editNote: (el) => editNote(item(el.dataset.id)),
    search(el, event, ctx) {
      ui.q = el.value;
      ctx.render();
    },
  },
};
