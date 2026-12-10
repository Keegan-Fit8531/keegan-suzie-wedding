// Small helpers shared by the planner views: escaping, ids, money, dates and the guest list.

export const WEDDING_DATE = '2027-02-20';
export const DAYS = [
  { date: '2027-02-19', label: 'Day before', short: 'Fri 19 Feb' },
  { date: '2027-02-20', label: 'Wedding day', short: 'Sat 20 Feb' },
  { date: '2027-02-21', label: 'Day after', short: 'Sun 21 Feb' },
];

export const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
}[c]));

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const ID_CHARS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newId(prefix = 'p') {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `${prefix}_${[...bytes].map((b) => ID_CHARS[b % ID_CHARS.length]).join('')}`;
}

/** A link the page can safely use: http(s), mailto or tel; "example.com" becomes https://example.com. */
export function safeUrl(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (/^(mailto|tel):/i.test(text)) return text;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}
export const hostOf = (value) => {
  try { return new URL(safeUrl(value)).hostname.replace(/^www\./, ''); } catch { return ''; }
};

// --- Money: whole cents, like Paydays ---------------------------------------------------------------------------
const moneyFormat = (cents) => new Intl.NumberFormat('en-NZ', {
  style: 'currency', currency: 'NZD', minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2,
});
export const money = (cents) => (Number.isFinite(cents) ? moneyFormat(cents).format(cents / 100) : '');
/** "$1,250.50" → 125050. Empty → null. Anything else that isn't a number → NaN. */
export function parseMoney(text) {
  const clean = String(text ?? '').replace(/[\s,$]/g, '').replace(/^NZD/i, '');
  if (!clean) return null;
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return NaN;
  return Math.round(Number(clean) * 100);
}
export const moneyInput = (cents) => (Number.isFinite(cents) ? (cents / 100).toFixed(cents % 100 ? 2 : 0) : '');

// --- Dates: plain YYYY-MM-DD strings, in local time -------------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => toISO(new Date());
const utc = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
export const isISODate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 86400000);
export const daysUntil = (iso) => daysBetween(todayISO(), iso);
export const addDays = (iso, days) => {
  const d = new Date(utc(iso) + days * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

export function formatDate(iso, { weekday = true } = {}) {
  if (!isISODate(iso)) return '';
  const date = new Date(`${iso}T12:00:00`);
  const year = date.getFullYear();
  const showYear = year !== new Date().getFullYear() && year !== 2027;
  return date.toLocaleDateString('en-NZ', {
    weekday: weekday ? 'short' : undefined, day: 'numeric', month: 'short', year: showYear ? 'numeric' : undefined,
  });
}

/** "today", "in 3 days", "2 days overdue", or the date when it's further away. */
export function dueLabel(iso, { done = false } = {}) {
  if (!isISODate(iso)) return '';
  const days = daysUntil(iso);
  if (done || days > 13) return formatDate(iso);
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days > 1) return `Due in ${days} days`;
  if (days === -1) return 'Due yesterday';
  return `${-days} days overdue`;
}
export const dueState = (iso, done = false) => {
  if (done || !isISODate(iso)) return '';
  const days = daysUntil(iso);
  return days < 0 ? 'overdue' : days <= 7 ? 'soon' : '';
};

export function formatTime(hhmm) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!match) return '';
  const h = Number(match[1]);
  return `${h % 12 || 12}:${match[2]} ${h < 12 ? 'am' : 'pm'}`;
}

export function ago(iso) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '';
  const minutes = Math.round((Date.now() - at) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${plural(hours, 'hour')} ago`;
  return new Date(at).toLocaleString('en-NZ', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export const byText = (key) => (a, b) => String(a[key] || '').localeCompare(String(b[key] || ''), 'en-NZ', { sensitivity: 'base' });

// --- Guests, from the host dashboard -----------------------------------------------------------------------------
export function guestDisplayName(guest = {}) {
  const nickname = (guest.name || '').trim();
  const legalName = (guest.legal_name || '').trim();
  if (nickname && legalName && legalName.toLowerCase() !== nickname.toLowerCase()) return `${legalName} (${nickname})`;
  return legalName || nickname;
}
export function partyTitle(party) {
  if (party.label?.trim()) return party.label.trim();
  return party.guests.map((guest) => guestDisplayName(guest)).filter(Boolean).join(', ') || 'Untitled invitation';
}
export const ROLE_LABELS = {
  maid_of_honor: 'Maid of honour', bridesmaid: 'Bridesmaid', best_man: 'Best man', groomsman: 'Groomsman',
};

/**
 * Everyone on every invitation, named guests and their plus-one and kid places, each with whether they're coming
 * (true, false, or null for no answer yet). Ids are the dashboard's guest ids, as strings.
 */
export function guestList(dashboard) {
  const out = [];
  for (const party of dashboard?.parties || []) {
    const responses = party.rsvp?.guest_responses || {};
    const answer = (id) => {
      const value = responses[id] ?? responses[String(id)];
      if (value === true || value === 'true') return true;
      if (value === false || value === 'false') return false;
      return null;
    };
    const base = {
      party: party.id, partyTitle: partyTitle(party), side: party.wedding_side || null,
      dietary: (party.rsvp?.dietary_notes || '').trim(),
    };
    for (const guest of party.guests || []) {
      const name = guestDisplayName(guest) || 'Guest';
      out.push({ ...base, id: String(guest.id), name, type: guest.guest_type || 'guest', coming: answer(guest.id), slot: false });
      const first = name.split(/[\s(]/)[0];
      const slots = guest.plus_ones || [];
      const plusOnes = slots.filter((s) => s.guest_type !== 'child');
      const kids = slots.filter((s) => s.guest_type === 'child');
      [[plusOnes, 'plus one'], [kids, 'kid']].forEach(([list, noun]) => list.forEach((slot, n) => {
        const own = guestDisplayName(slot);
        out.push({
          ...base, id: String(slot.id), slot: true, type: slot.guest_type || 'guest', coming: answer(slot.id),
          name: own || `${first}’s ${noun}${list.length > 1 ? ` ${n + 1}` : ''}`,
        });
      }));
    }
  }
  return out;
}
