// The planner's pop-up form (one dialog, built from a list of fields), confirmations and small notices.

import { esc, parseMoney, moneyInput, isISODate } from './util.js';
import { isConflict } from './api.js';

// One dialog for forms and one for questions, so a form's Delete can ask "are you sure?" on top of it.
const dialogs = {};
function getDialog(name = 'form') {
  if (!dialogs[name]) {
    dialogs[name] = document.createElement('dialog');
    dialogs[name].className = `host-dialog planner-dialog planner-dialog--${name}`;
    document.body.append(dialogs[name]);
  }
  return dialogs[name];
}

/**
 * Field types: text, textarea, number, money (whole cents), date, time, select, checkbox, checks (several
 * values), url, email, tel. Shared options: name, label, hint, required, max, placeholder, list (suggestions),
 * options ([{value, label}]), half (two to a row on wide screens), show (values → whether to show it).
 */
function fieldMarkup(field, value) {
  const id = `pf-${field.name}`;
  const hint = field.hint ? `<span>${esc(field.hint)}</span>` : '';
  const required = field.required ? 'required' : '';
  const optional = !field.required && field.type !== 'select';
  const label = `<span class="form-field__heading">${esc(field.label)}${optional ? ' <span>Optional</span>' : ''}</span>`;
  const cls = `form-field planner-field${field.half ? ' planner-field--half' : ''}`;
  const attrs = `name="${esc(field.name)}" id="${id}" ${required} ${field.placeholder ? `placeholder="${esc(field.placeholder)}"` : ''}`;
  const list = field.list?.length ? `<datalist id="${id}-list">${field.list.map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>` : '';
  switch (field.type) {
    case 'textarea':
      return `<label class="${cls}">${label}<textarea ${attrs} rows="${field.rows || 4}" maxlength="${field.max || 2000}">${esc(value ?? '')}</textarea>${hint}</label>`;
    case 'select':
      return `<label class="${cls}">${label}<select ${attrs}>${field.options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(value ?? field.default ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>${hint}</label>`;
    case 'checkbox':
      return `<label class="planner-check${field.half ? ' planner-field--half' : ''}"><input type="checkbox" name="${esc(field.name)}" ${value ? 'checked' : ''} /> ${esc(field.label)}</label>`;
    case 'checks': {
      const chosen = new Set((value || []).map(String));
      const boxes = field.options.length
        ? field.options.map((o) => `<label><input type="checkbox" name="${esc(field.name)}" value="${esc(o.value)}" ${chosen.has(String(o.value)) ? 'checked' : ''} /> ${esc(o.label)}</label>`).join('')
        : `<p class="planner-muted">${esc(field.empty || 'Nothing to choose yet.')}</p>`;
      return `<fieldset class="planner-checks"><legend>${esc(field.label)}</legend>${hint}<div>${boxes}</div></fieldset>`;
    }
    case 'money':
      return `<label class="${cls}">${label}<span class="planner-money"><span aria-hidden="true">$</span><input ${attrs} inputmode="decimal" autocomplete="off" value="${esc(moneyInput(value))}" /></span>${hint}</label>`;
    case 'number':
      return `<label class="${cls}">${label}<input type="number" ${attrs} min="${field.min ?? 0}" max="${field.maxValue ?? 100000}" step="${field.step || 1}" value="${esc(value ?? '')}" />${hint}</label>`;
    default: {
      const type = ['date', 'time', 'url', 'email', 'tel'].includes(field.type) ? field.type : 'text';
      const inputType = type === 'url' ? 'text' : type; // "example.com" is fine: links get https:// added.
      const extra = type === 'url' ? 'inputmode="url" autocomplete="off"' : type === 'tel' ? 'autocomplete="off"' : '';
      return `<label class="${cls}">${label}<input type="${inputType}" ${attrs} ${extra} ${list ? `list="${id}-list"` : ''} maxlength="${field.max || 200}" value="${esc(value ?? '')}" />${list}${hint}</label>`;
    }
  }
}

function readValues(form, fields) {
  const data = new FormData(form);
  const out = {};
  for (const field of fields) {
    if (field.type === 'checkbox') out[field.name] = data.has(field.name);
    else if (field.type === 'checks') out[field.name] = data.getAll(field.name);
    else {
      const raw = String(data.get(field.name) ?? '').trim();
      if (field.type === 'money') out[field.name] = parseMoney(raw);
      else if (field.type === 'number') out[field.name] = raw === '' ? null : Number(raw);
      else out[field.name] = raw === '' ? null : raw;
    }
  }
  return out;
}

function problemWith(fields, values) {
  for (const field of fields) {
    const value = values[field.name];
    if (field.type === 'money' && Number.isNaN(value)) return `${field.label}: use a number, like 250 or 1,250.50.`;
    if (field.type === 'money' && field.required && value == null) return `${field.label} is needed.`;
    if (field.type === 'date' && value && !isISODate(value)) return `${field.label}: choose a date.`;
  }
  return '';
}

/**
 * Open the form. onSubmit(values, {force}) saves and may throw: a clash (someone changed it meanwhile) offers
 * "save again to keep your version", which calls onSubmit with force true. Resolves true when saved.
 */
export function openForm({ title, fields, values = {}, submitLabel = 'Save', onSubmit, onDelete, deleteLabel = 'Delete', intro = '', after = '' }) {
  const dlg = getDialog();
  dlg.innerHTML = `
    <form method="dialog" novalidate>
      <div class="host-dialog__heading">
        <h2 class="section__title">${esc(title)}</h2>
        <button class="host-dialog__close" type="button" data-close aria-label="Close">×</button>
      </div>
      ${intro ? `<p class="planner-dialog__intro">${intro}</p>` : ''}
      <div class="planner-form">${fields.map((f) => `<div class="planner-form__slot${f.half ? ' planner-form__slot--half' : ''}" data-slot="${esc(f.name)}">${fieldMarkup(f, values[f.name])}</div>`).join('')}</div>
      ${after}
      <p class="form-status" aria-live="polite"></p>
      <div class="host-dialog__actions">
        ${onDelete ? `<button class="host-action host-action--danger planner-dialog__delete" type="button" data-delete>${esc(deleteLabel)}</button>` : ''}
        <button class="btn btn--secondary" type="button" data-close>Cancel</button>
        <button class="btn btn--primary" type="submit">${esc(submitLabel)}</button>
      </div>
    </form>`;
  const form = dlg.querySelector('form');
  const status = form.querySelector('.form-status');
  const submit = form.querySelector('[type="submit"]');
  let force = false;

  const applyShow = () => {
    const now = readValues(form, fields);
    fields.forEach((f) => {
      if (!f.show) return;
      form.querySelector(`[data-slot="${f.name}"]`).hidden = !f.show(now);
    });
  };
  applyShow();
  form.addEventListener('change', applyShow);

  return new Promise((resolve) => {
    let saved = false;
    const close = () => dlg.close();
    dlg.addEventListener('close', () => resolve(saved), { once: true });
    form.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    form.querySelector('[data-delete]')?.addEventListener('click', async () => {
      try {
        if (await onDelete()) {
          saved = true;
          close();
        }
      } catch (error) {
        status.textContent = error.message;
      }
    });
    // Enter in a one-line box shouldn't send the form by surprise; the Save button does.
    form.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target.tagName === 'INPUT' && event.target.type !== 'submit') event.preventDefault();
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      const all = readValues(form, fields);
      // Hidden fields don't count.
      fields.forEach((f) => { if (f.show && !f.show(all)) all[f.name] = null; });
      const missing = fields.find((f) => f.required && (!f.show || f.show(all)) && (all[f.name] == null || all[f.name] === ''));
      const problem = missing ? `${missing.label} is needed.` : problemWith(fields, all);
      if (problem) {
        status.textContent = problem;
        status.classList.add('is-error');
        (missing && form.querySelector(`[name="${missing.name}"]`))?.focus();
        return;
      }
      status.classList.remove('is-error');
      status.textContent = 'Saving…';
      submit.disabled = true;
      try {
        await onSubmit(all, { force });
        saved = true;
        close();
      } catch (error) {
        status.classList.add('is-error');
        if (isConflict(error)) {
          force = true;
          status.textContent = 'Someone changed this on another device while you had it open. Save again to keep your version, or Cancel to see theirs.';
          submit.textContent = 'Save my version';
        } else status.textContent = error.message || 'Couldn’t save. Please try again.';
      } finally {
        submit.disabled = false;
      }
    });
    dlg.showModal();
    const first = form.querySelector('input:not([type=hidden]):not([type=checkbox]), textarea, select');
    if (first && !values[first.name]) first.focus();
  });
}

/** A yes/no question in the planner's own style. Resolves true for yes. */
export function confirmBox(message, { yes = 'Delete', danger = true } = {}) {
  const dlg = getDialog('confirm');
  dlg.innerHTML = `
    <form method="dialog" class="planner-confirm">
      <p>${esc(message)}</p>
      <div class="host-dialog__actions">
        <button class="btn btn--secondary" value="no">Cancel</button>
        <button class="btn btn--primary${danger ? ' planner-danger' : ''}" value="yes">${esc(yes)}</button>
      </div>
    </form>`;
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'yes'), { once: true });
    dlg.returnValue = '';
    dlg.showModal();
    dlg.querySelector('[value="yes"]').focus();
  });
}

/** A short notice at the bottom of the screen, with an optional button (e.g. Undo). */
let toastEl;
let toastTimer;
export function toast(message, { action, onAction, error = false, ms = 6000 } = {}) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'planner-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.append(toastEl);
  }
  clearTimeout(toastTimer);
  toastEl.classList.toggle('is-error', error);
  toastEl.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  toastEl.querySelector('button')?.addEventListener('click', async () => {
    toastEl.classList.remove('is-shown');
    try {
      await onAction();
    } catch (err) {
      toast(err.message, { error: true });
    }
  });
  toastEl.classList.add('is-shown');
  toastTimer = setTimeout(() => toastEl.classList.remove('is-shown'), ms);
}

/** Run something that saves; if it fails, say why. */
export async function attempt(fn) {
  try {
    return await fn();
  } catch (error) {
    toast(error.message || 'Something went wrong. Please try again.', { error: true });
    return undefined;
  }
}

/** Copy text, falling back to the old way where the clipboard API isn't allowed (e.g. plain http on a phone). */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    box.setAttribute('readonly', '');
    box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.append(box);
    box.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    box.remove();
    return ok;
  }
}
