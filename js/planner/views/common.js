// Bits of markup and behaviour the planner sections share.

import * as store from '../store.js';
import { esc, safeUrl, hostOf } from '../util.js';
import { toast, confirmBox } from '../ui.js';

/** Delete an item, with Undo on the notice. Resolves true (for a form's Delete button). */
export async function removeWithUndo(row, label, { afterUndo } = {}) {
  await store.remove(row.id);
  toast(`${label} deleted.`, {
    action: 'Undo',
    onAction: async () => {
      await store.restore(row.id);
      await afterUndo?.();
    },
  });
  return true;
}

/** Add one of the ready-made lists (templates.js), after asking. */
export async function addStarter(list, what) {
  if (!await confirmBox(`Add ${list.length} ${what}? You can change or delete any of them afterwards.`, { yes: 'Add them', danger: false })) return;
  await store.addMany(list);
  toast(`Added ${list.length} ${what}.`);
}

/** A box in a form, by name (form.title and form.name are the form's own title and name, not its boxes). */
export const box = (form, name) => form.elements.namedItem(name);

export const tag = (text, tone = '') => (text ? `<span class="planner-tag${tone ? ` planner-tag--${tone}` : ''}">${esc(text)}</span>` : '');

export function linkOut(url, text) {
  const href = safeUrl(url);
  if (!href) return text ? esc(text) : '';
  return `<a class="planner-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text || hostOf(href) || href)}</a>`;
}

export const telLink = (phone) => (phone ? `<a class="planner-link" href="tel:${esc(String(phone).replace(/[^\d+]/g, ''))}">${esc(phone)}</a>` : '');
export const mailLink = (email) => (email ? `<a class="planner-link" href="mailto:${esc(email)}">${esc(email)}</a>` : '');

export const matches = (q, ...texts) => {
  const needle = String(q || '').trim().toLowerCase();
  return !needle || texts.some((t) => String(t || '').toLowerCase().includes(needle));
};

/** Buttons to pick one of a few values (filters). */
export function chips(name, value, options, label) {
  return `<div class="planner-chips" role="group" aria-label="${esc(label)}">${options.map((o) => `
    <button type="button" data-action="${esc(name)}" data-value="${esc(o.value)}" aria-pressed="${String(o.value) === String(value)}">${esc(o.label)}${o.count != null ? ` <span>${o.count}</span>` : ''}</button>`).join('')}</div>`;
}

export function empty(text, buttons = '') {
  return `<div class="host-empty planner-empty"><p>${text}</p>${buttons ? `<div class="planner-empty__actions">${buttons}</div>` : ''}</div>`;
}

/** A tick box for a row (done, got it). */
export const tick = (id, checked, label, action = 'toggle') => `
  <label class="planner-tick"><input type="checkbox" data-change="${action}" data-id="${esc(id)}" data-focus="tick-${esc(id)}" ${checked ? 'checked' : ''} /><span class="visually-hidden">${esc(label)}</span></label>`;

export const section = (title, body, { count, actions = '', id = '' } = {}) => `
  <section class="planner-section"${id ? ` id="${esc(id)}"` : ''}>
    <div class="planner-section__head"><h2>${esc(title)}${count != null ? ` <span class="planner-count">${count}</span>` : ''}</h2>${actions ? `<div class="planner-section__actions" data-print-hide>${actions}</div>` : ''}</div>
    ${body}
  </section>`;
