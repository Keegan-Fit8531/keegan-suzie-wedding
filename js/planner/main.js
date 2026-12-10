// The host dashboard's Planner tab. host.js runs the Guests tab and tells this module the PIN and guest list
// (the "host:dashboard" event) each time they change. Addresses: #planner, #planner/<section>; any other address
// is the Guests tab.

import { preview } from './api.js';
import { state, subscribe, load } from './store.js';
import { esc, daysUntil, WEDDING_DATE, guestList } from './util.js';
import { attempt } from './ui.js';
import overview from './views/overview.js';
import budget from './views/budget.js';
import todo from './views/todo.js';
import bookings from './views/bookings.js';
import shopping from './views/shopping.js';
import decor from './views/decor.js';
import seating from './views/seating.js';
import schedule from './views/schedule.js';
import helpers from './views/helpers.js';
import links from './views/links.js';

const VIEWS = [overview, todo, budget, bookings, shopping, decor, seating, schedule, helpers, links];
const guestsPanel = document.querySelector('[data-host-panel="guests"]');
const plannerPanel = document.querySelector('[data-host-panel="planner"]');
const nav = document.querySelector('[data-planner-nav]');
const root = document.querySelector('[data-planner-root]');
const tabs = [...document.querySelectorAll('[data-host-tab]')];

let route = { view: 'overview', param: '' };
const drafts = {}; // what's typed in boxes marked data-keep, so a refresh doesn't wipe it
let guestsCache = { from: null, list: [] };

const ctx = {
  state,
  route: () => route,
  ui: {}, // each section's own on-screen choices (filters and so on), by section id
  guests() {
    if (guestsCache.from !== state.dashboard) guestsCache = { from: state.dashboard, list: guestList(state.dashboard) };
    return guestsCache.list;
  },
  go(view, param = '') {
    const hash = `#planner${view && view !== 'overview' ? `/${view}` : ''}${param ? `/${encodeURIComponent(param)}` : ''}`;
    if (location.hash !== hash) location.hash = hash;
    else render();
  },
  clearDraft(...keys) {
    keys.forEach((key) => delete drafts[key]);
  },
  render: () => render(),
};

function parseHash() {
  const hash = decodeURIComponent(location.hash.slice(1));
  if (hash !== 'planner' && !hash.startsWith('planner/')) return null;
  const [, view = 'overview', param = ''] = hash.split('/');
  return { view: VIEWS.some((v) => v.id === view) ? view : 'overview', param };
}

nav.innerHTML = VIEWS.map((v) => `<a href="#planner${v.id === 'overview' ? '' : `/${v.id}`}" data-nav="${v.id}">${esc(v.label)}</a>`).join('');

function showTab({ scroll = false } = {}) {
  const planner = parseHash();
  guestsPanel.hidden = Boolean(planner);
  plannerPanel.hidden = !planner;
  tabs.forEach((tab) => {
    const on = (tab.dataset.hostTab === 'planner') === Boolean(planner);
    if (on) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  if (!planner) return;
  const moved = planner.view !== route.view;
  route = planner;
  nav.querySelectorAll('[data-nav]').forEach((link) => {
    if (link.dataset.nav === route.view) {
      link.setAttribute('aria-current', 'page');
      if (moved) link.scrollIntoView({ block: 'nearest', inline: 'center' });
    } else link.removeAttribute('aria-current');
  });
  if (state.pin && state.status === 'idle') load();
  render();
  if (scroll || moved) document.querySelector('[data-host-tabs]')?.scrollIntoView({ block: 'start' });
}

function banner() {
  if (!preview) return '';
  const guests = preview.mode === 'sample'
    ? `made-up guests (PIN ${esc(preview.samplePin || '')})`
    : 'a read-only copy of your live guest list';
  return `<p class="planner-preview" data-print-hide><strong>Local preview.</strong> Planner changes are saved on this computer only, in ${esc(preview.file || '.preview/')}. Guests: ${guests}. Nothing on the live site changes.</p>`;
}

function statusMarkup() {
  if (state.status === 'loading' || state.status === 'idle') return '<p class="planner-loading">Loading the planner…</p>';
  if (state.status === 'missing') {
    return `<div class="host-empty planner-missing"><h2>The planner isn’t switched on yet</h2>
      <p>Its storage needs adding to the wedding database first (supabase/planner.sql). Until then you can try it in the local preview: see tools/README.md.</p>
      <button class="host-action" type="button" data-action="retry">Try again</button></div>`;
  }
  if (state.status === 'nopin') {
    return `<div class="host-empty planner-missing"><h2>The planner doesn’t know your PIN yet</h2>
      <p>The guest list took your PIN, but the planner checks its own copy, which hasn’t been set. tools/README.md (The live planner, Change the host PIN) says how.</p>
      <button class="host-action" type="button" data-action="retry">Try again</button></div>`;
  }
  if (state.status === 'error') {
    return `<div class="host-empty"><p>${esc(state.error || 'Couldn’t load the planner.')}</p><button class="host-action" type="button" data-action="retry">Try again</button></div>`;
  }
  return '';
}

function render() {
  if (plannerPanel.hidden || !root) return;
  const view = VIEWS.find((v) => v.id === route.view) || overview;
  const active = document.activeElement;
  const focusKey = active && root.contains(active) ? active.dataset.focus : null;
  const selection = focusKey && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
  const days = daysUntil(WEDDING_DATE);
  const countdown = days > 0 ? `<strong>${days}</strong> ${days === 1 ? 'day' : 'days'} to go` : days === 0 ? '<strong>Today’s the day</strong>' : 'Married!';
  const waiting = statusMarkup();
  root.innerHTML = `
    ${banner()}
    <div class="planner-head">
      <div>
        <p class="section__eyebrow section__eyebrow--caps">Wedding planner</p>
        <h1 class="section__title">${esc(view.title || view.label)}</h1>
      </div>
      <p class="planner-countdown" title="Saturday 20 February 2027">${countdown}</p>
    </div>
    ${waiting || `<div class="planner-view planner-view--${view.id}">${view.render(ctx)}</div>`}`;
  root.querySelectorAll('[data-keep]').forEach((el) => {
    if (el.dataset.keep in drafts) el.value = drafts[el.dataset.keep];
  });
  if (focusKey) {
    const el = root.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (selection) try { el.setSelectionRange(...selection); } catch { /* not a text box */ }
    }
  }
  if (!waiting) view.after?.(root, ctx);
}

// One set of listeners for every section: data-action (click), data-change, data-input and data-submit name a
// function in the current section's actions.
const currentView = () => VIEWS.find((v) => v.id === route.view) || overview;
const dispatch = (name, el, event) => {
  if (name === 'retry') return load();
  const fn = currentView().actions?.[name];
  if (fn) return attempt(() => fn(el, event, ctx));
  return undefined;
};
root.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (el && root.contains(el)) {
    event.preventDefault();
    dispatch(el.dataset.action, el, event);
  }
});
root.addEventListener('change', (event) => {
  const el = event.target.closest('[data-change]');
  if (el) dispatch(el.dataset.change, el, event);
});
root.addEventListener('input', (event) => {
  const el = event.target;
  if (el.dataset.keep) drafts[el.dataset.keep] = el.value;
  if (el.dataset.input) dispatch(el.dataset.input, el, event);
});
root.addEventListener('submit', (event) => {
  const form = event.target.closest('[data-submit]');
  if (!form) return;
  event.preventDefault();
  dispatch(form.dataset.submit, form, event);
});

subscribe(render);
window.addEventListener('hashchange', () => showTab());

function onDashboard(detail) {
  if (!detail) return;
  const newPin = detail.pin !== state.pin;
  state.pin = detail.pin;
  state.dashboard = detail.dashboard;
  if (newPin) state.status = 'idle';
  if (!plannerPanel.hidden && state.status === 'idle') load();
  else render();
}
window.addEventListener('host:dashboard', (event) => onDashboard(event.detail));
onDashboard(window.hostDashboard);

// See changes made on another phone, or by Paydays, when coming back to the tab (and every few minutes while open).
const refresh = () => {
  if (document.visibilityState !== 'visible' || plannerPanel.hidden || state.status !== 'ready') return;
  if (Date.now() - state.loadedAt > 20000 && !document.querySelector('dialog[open]')) load();
};
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 180000);

showTab();
