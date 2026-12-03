export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function safeUrl(value, base = window.location.origin) {
  if (!value || value === '#') return null;
  try {
    const url = new URL(value, base);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

export function reportQuery(state) {
  const query = new URLSearchParams({ page: String(state.page), pageSize: String(state.pageSize),
    search: state.search, contentType: state.contentType,
    sortBy: state.sortBy, direction: state.direction });
  if (state.published) query.set('published', state.published);
  for (const key of ['publicationState', 'attention', 'change']) if (state[key]) query.set(key, state[key]);
  if (state.editAge !== '' && state.editAge != null) query.set('editAge', state.editAge);
  if (state.section !== '' && state.section != null) query.set('section', state.section);
  return query;
}

export function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(date);
}

export const reportColumns = [
  { key: 'id', label: 'ID', width: 90 },
  { key: 'title', label: 'Title', width: 220 },
  { key: 'path', label: 'Content path', width: 280 },
  { key: 'lastEdited', label: 'Last edit', width: 180 },
  { key: 'contentType', label: 'Content type', width: 170 },
  { key: 'review', label: 'Status / review', width: 240 },
  { key: 'url', label: 'URL', width: 280 }
];

// Namespace report parameters so the backoffice can keep its own navigation state.
export function restoreView(defaults, location = window.location, storage) {
  const params = new URLSearchParams(location.search);
  const bookmarked = params.has('inventory');
  let saved = {};
  if (!bookmarked) {
    try { saved = JSON.parse((storage ?? window.sessionStorage).getItem('content-inventory-view') || '{}'); } catch { /* Storage is optional. */ }
  }
  const state = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const value = bookmarked ? params.get('ci_' + key) : saved?.[key];
    if (value != null && (typeof value === 'string' || typeof value === 'number')) state[key] = String(value);
  }
  state.page = Math.max(1, Math.min(2147483647, Number.parseInt(state.page, 10) || 1));
  state.pageSize = [25, 50, 100, 250].includes(Number(state.pageSize)) ? Number(state.pageSize) : 50;
  const valid = {
    published: ['', 'true', 'false'], publicationState: ['', 'live', 'published', 'pending', 'unpublished'],
    attention: ['', 'any', 'stale', 'missingTitle', 'missingUrl'],
    change: ['', 'added', 'updated', 'newlyUnpublished', 'removed', 'unchanged'],
    editAge: ['', '0', '1', '2', '3'], direction: ['asc', 'desc'],
    sortBy: ['lastEdited', 'title', 'treeOrder', 'path', 'contentType', 'id', 'url']
  };
  for (const [key, values] of Object.entries(valid)) if (!values.includes(state[key])) state[key] = defaults[key];
  if (state.published && !state.publicationState) state.publicationState = state.published === 'true' ? 'live' : 'unpublished';
  state.published = '';
  if (!/^\d*$/.test(state.section)) state.section = '';
  return state;
}

export function saveView(state) {
  try { window.sessionStorage.setItem('content-inventory-view', JSON.stringify(state)); } catch { /* Storage is optional. */ }
  const url = new URL(window.location.href);
  url.searchParams.set('inventory', '1');
  for (const [key, value] of Object.entries(state)) {
    if (value !== '') url.searchParams.set('ci_' + key, String(value));
    else url.searchParams.delete('ci_' + key);
  }
  try { window.history.replaceState(window.history.state, '', url); } catch { /* Embedded hosts may restrict URL updates. */ }
  return url.href;
}
