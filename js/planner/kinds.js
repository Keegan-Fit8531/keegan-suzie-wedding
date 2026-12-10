// What each kind of planner item holds, and the choices shared between sections.

import { items, item } from './store.js';
import { byText } from './util.js';

export const COUPLE = ['Keegan', 'Suzie'];

export const TASK_AREAS = ['Venue', 'Ceremony', 'Reception', 'Food & drink', 'Attire', 'Decor', 'Guests', 'Photos', 'Music', 'Stay', 'Admin', 'Honeymoon', 'Other'];

export const SUPPLIER_STATUS = [
  { value: 'idea', label: 'To find' },
  { value: 'asked', label: 'Asked' },
  { value: 'quoted', label: 'Quoted' },
  { value: 'booked', label: 'Booked' },
  { value: 'paid', label: 'Paid in full' },
  { value: 'no', label: 'Not using' },
];
export const SERVICES = ['Venue', 'Celebrant', 'Photographer', 'Videographer', 'Catering', 'Bar & drinks', 'Cake', 'Flowers', 'Music / DJ', 'Hire', 'Lighting', 'Hair', 'Makeup', 'Attire', 'Rings', 'Stationery', 'Transport', 'Accommodation', 'Other'];

export const ITEM_STATUS = [
  { value: 'idea', label: 'Idea' },
  { value: 'buy', label: 'To get' },
  { value: 'ordered', label: 'Ordered' },
  { value: 'have', label: 'Got it' },
];
export const ITEM_HOW = [
  { value: 'buy', label: 'Buy' },
  { value: 'hire', label: 'Hire' },
  { value: 'borrow', label: 'Borrow' },
  { value: 'make', label: 'Make (DIY)' },
];
export const ITEM_CATEGORIES = ['Decor', 'Ceremony', 'Reception', 'Tableware', 'Bar', 'Signs', 'Lighting', 'Favours', 'Stationery', 'Attire', 'Kids', 'Other'];

export const JOB_PHASES = [
  { value: 'before', label: 'Before the day' },
  { value: 'setup', label: 'Setting up' },
  { value: 'ceremony', label: 'Ceremony' },
  { value: 'reception', label: 'Reception' },
  { value: 'packdown', label: 'Packing down' },
];
export const ROLES = ['Best man', 'Maid of honour', 'Bridesmaid', 'Groomsman', 'MC', 'Usher', 'Parent', 'Setup crew', 'Friend', 'Family'];
export const LINK_CATEGORIES = ['Inspiration', 'Suppliers', 'Shopping', 'Venue', 'Guests', 'Admin', 'Other'];

export const labelOf = (list, value) => list.find((o) => o.value === value)?.label || '';

// --- Choices built from what's in the planner ----------------------------------------------------------------
export const zones = () => items('zone');
export const people = () => items('person').sort((a, b) => byText('name')(a.data, b.data));
export const suppliers = () => items('supplier').sort((a, b) => byText('name')(a.data, b.data));

export const zoneOptions = (none = 'Not set') => [{ value: '', label: none }, ...zones().map((z) => ({ value: z.id, label: z.data.name || 'Untitled area' }))];
export const supplierOptions = () => [{ value: '', label: 'None' }, ...suppliers().map((s) => ({ value: s.id, label: s.data.name || s.data.service || 'Untitled booking' }))];
export const personOptions = () => people().map((p) => ({ value: p.id, label: p.data.role ? `${p.data.name} · ${p.data.role}` : p.data.name }));
/** Names to suggest for "who": the two of you, then your helpers. */
export const whoList = () => [...COUPLE, 'Both', ...people().map((p) => p.data.name).filter(Boolean)];

export const zoneName = (id) => (id && item(id)?.kind === 'zone' && item(id).data.name) || '';
export const personName = (id) => (id && item(id)?.kind === 'person' && item(id).data.name) || '';
