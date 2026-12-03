import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const assets = new URL('../src/Umbraco.ContentInventory.Report/wwwroot/App_Plugins/ContentInventory/', import.meta.url);
const helpers = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(new URL('content-inventory.helpers.js', assets), 'utf8')).toString('base64'));
const defaults = { page: 1, pageSize: 50, search: '', contentType: '', published: '', publicationState: '', attention: '', change: '', editAge: '', section: '', sortBy: 'lastEdited', direction: 'desc' };
const store = value => ({ getItem: () => JSON.stringify(value) });

test('bookmarks restore every filter and override the previous session view', () => {
  const state = helpers.restoreView(defaults, { search: '?inventory=1&ci_attention=stale&ci_publicationState=pending&ci_change=updated&ci_section=0&ci_page=3&ci_pageSize=100&ci_search=News&ci_contentType=Article&ci_editAge=3&ci_sortBy=title&ci_direction=asc' }, store({ search: 'old' }));
  assert.deepEqual(state, { ...defaults, attention: 'stale', publicationState: 'pending', change: 'updated', section: '0', page: 3, pageSize: 100, search: 'News', contentType: 'Article', editAge: '3', sortBy: 'title', direction: 'asc' });
});

test('a clean bookmark overrides saved filters and invalid values are bounded', () => {
  assert.deepEqual(helpers.restoreView(defaults, { search: '?inventory=1' }, store({ attention: 'stale' })), defaults);
  const restored = helpers.restoreView(defaults, { search: '?inventory=1&ci_page=-2&ci_pageSize=5000&ci_attention=invalid&ci_section=-1&ci_editAge=99&ci_direction=invalid' }, store({}));
  assert.deepEqual(restored, defaults);
});

test('session restore tolerates blocked storage and corrupt saved state', () => {
  assert.equal(helpers.restoreView(defaults, { search: '' }, store({ attention: 'missingTitle' })).attention, 'missingTitle');
  assert.deepEqual(helpers.restoreView(defaults, { search: '' }, { getItem() { throw new Error('Blocked'); } }), defaults);
  assert.deepEqual(helpers.restoreView(defaults, { search: '' }, { getItem: () => '{broken' }), defaults);
  assert.deepEqual(helpers.restoreView(defaults, { search: '' }, store(null)), defaults);
});

test('legacy publication filters are restored as visible publication states', () => {
  const restored = helpers.restoreView(defaults, { search: '?inventory=1&ci_published=true' }, store({}));
  assert.equal(restored.publicationState, 'live');
  assert.equal(restored.published, '');
});

test('query and bookmarks preserve zero-valued filters and unrelated navigation', () => {
  const state = { ...defaults, attention: 'missingUrl', change: 'removed', publicationState: 'pending', editAge: '0', section: '0', search: 'A & B' };
  const query = helpers.reportQuery(state);
  for (const key of ['attention', 'change', 'publicationState', 'editAge', 'section', 'search']) assert.equal(query.get(key), state[key]);
  let address;
  let stored;
  globalThis.window = {
    location: { href: 'https://example.test/umbraco/dashboard?other=keep#anchor' },
    sessionStorage: { setItem(key, value) { stored = JSON.parse(value); } },
    history: { state: {}, replaceState(state, title, url) { address = url.href; } }
  };
  const link = helpers.saveView(state);
  assert.equal(address, link);
  const url = new URL(link);
  assert.equal(url.searchParams.get('other'), 'keep');
  assert.equal(url.hash, '#anchor');
  assert.deepEqual(helpers.restoreView(defaults, url, store({})), state);
  assert.deepEqual(stored, state);
  window.sessionStorage.setItem = () => { throw new Error('Blocked'); };
  window.history.replaceState = () => { throw new Error('Blocked'); };
  assert.doesNotThrow(() => helpers.saveView(state));
});

test('unsafe URLs and content are escaped', () => {
  assert.equal(helpers.safeUrl('javascript:alert(1)', 'https://example.test'), null);
  assert.equal(helpers.safeUrl('data:text/html,hello', 'https://example.test'), null);
  assert.equal(helpers.escapeHtml('<img onerror="bad">'), '&lt;img onerror=&quot;bad&quot;&gt;');
});

function dashboard(http = {}) {
  class Element {
    handlers = {};
    dataset = {};
    style = {};
    classList = { toggle() {} };
    addEventListener(name, handler) { this.handlers[name] = handler; }
    attributes = {};
    setAttribute(key, value) { this.attributes[key] = value; }
    getAttribute(key) { return this.attributes[key]; }
    setPointerCapture(id) { this.captured = id; }
    hasPointerCapture(id) { return this.captured === id; }
    releasePointerCapture() { this.captured = undefined; }
    focus() {}
    attachShadow() {
      const elements = new Map();
      this.shadowRoot = { innerHTML: '', querySelector(selector) {
        if (!elements.has(selector)) elements.set(selector, new Element());
        return elements.get(selector);
      } };
    }
  }
  const context = vm.createContext({
    HTMLElement: Element, UmbElementMixin: Base => class extends Base { connectedCallback() {} disconnectedCallback() {} },
    customElements: { define() {} }, html: helpers.escapeHtml, safeUrl: value => helpers.safeUrl(value, 'https://example.test'),
    formatDate: helpers.formatDate, reportQuery: helpers.reportQuery, restoreView: helpers.restoreView,
    saveView() {}, clearTimeout, setTimeout, AbortController,
    reportColumns: helpers.reportColumns,
    umbHttpClient: http, window: { location: { origin: 'https://example.test' } }
  });
  const source = fs.readFileSync(new URL('content-inventory.element.js', assets), 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace('export default class', 'class');
  vm.runInContext(source + '\nglobalThis.Inventory = ContentInventoryElement;', context);
  return new context.Inventory();
}

test('clear filters resets review, publication, change and section state', () => {
  const element = dashboard();
  element.state = { ...defaults, attention: 'stale', publicationState: 'pending', change: 'updated', section: '6', search: 'old' };
  let loads = 0;
  element.load = async () => { loads++; };
  element.bind();
  element.$('#clear').handlers.click();
  assert.deepEqual(JSON.parse(JSON.stringify(element.state)), defaults);
  assert.equal(loads, 1);
});

test('chart interactions apply visible filters', async () => {
  const element = dashboard();
  element.load = async () => {};
  element.bind();
  element.$('#stats').handlers.click({ target: { closest(selector) {
    return selector === '[data-type]' ? { dataset: { type: 'News', state: 'published' } } : null;
  } } });
  assert.equal(element.state.contentType, 'News');
  assert.equal(element.state.publicationState, 'live');
  assert.equal(element.$('#publicationState').value, 'live');
  const ageEvent = { target: { closest(selector) { return selector === '[data-age]' ? { dataset: { age: '0' } } : null; } } };
  element.$('#stats').handlers.click(ageEvent);
  assert.equal(element.state.editAge, '0');
  element.$('#stats').handlers.click(ageEvent);
  assert.equal(element.state.editAge, '');
});

test('rendering includes pending changes, restores charts, and escapes titles and types', () => {
  const element = dashboard();
  const row = { id: 1, key: 'key', title: '<script>bad</script>', path: 'Home', contentType: '<Page>', contentTypeAlias: 'page', url: 'javascript:bad', published: true, publicationState: 'pending', change: 'updated', missingTitle: true, needsAgeReview: true, lastEdited: '2025-01-01' };
  const markup = element.row(row);
  assert.ok(markup.includes('Published · pending changes'));
  assert.ok(markup.includes('Missing Title field'));
  assert.ok(markup.includes('Review age: over a year'));
  assert.ok(!markup.includes('href="javascript:'));
  assert.ok(markup.includes('&lt;script&gt;'));
  const removed = element.row({ ...row, change: 'removed', url: 'https://example.test/old' });
  assert.ok(!removed.includes('/workspace/document/edit/'));
  assert.ok(removed.includes('Previous scan'));
  assert.ok(element.typeChart([{ contentType: '<Page>', published: 2, unpublished: 1 }]).includes('&lt;Page&gt;'));
  assert.ok(element.ageChart([1, 2, 3, 4]).includes('data-age="0"'));
  element.result = { items: [row], total: 1, page: 1, pageSize: 50, published: 1, unpublished: 0, pendingChanges: 1, matchingContentTypes: 1,
    status: { generatedAt: '2026-01-02', previousGeneratedAt: '2026-01-01', isRefreshing: false },
    sections: [], publicationByType: [{ contentType: '<Page>', published: 1, unpublished: 0 }], editAgeCounts: [0, 0, 1, 0], contentTypes: ['<Page>'], changes: [{ change: 'updated', count: 1 }] };
  element.renderResult();
  assert.ok(element.$('#stats').innerHTML.includes('Publication by content type'));
  assert.ok(element.$('#stats').innerHTML.includes('Time since last edit'));
  assert.ok(element.$('#stats').innerHTML.includes('1 with pending changes'));
  const table = element.$('#content').innerHTML;
  for (const label of ['ID', 'Title', 'Content path', 'Last edit', 'Content type', 'Status / review', 'URL']) {
    assert.ok(table.includes('>' + label + '</span></th>'));
  }
  assert.ok(!table.includes('data-resize'));
  assert.ok(element.$('#changes').innerHTML.includes('Compared with'));
  assert.ok(element.$('#content').innerHTML.includes('tabindex="0" role="region" aria-label="Content inventory table"'));
  element.$('.table-wrap').scrollLeft = 350;
  element.renderTable();
  assert.equal(element.$('.table-wrap').scrollLeft, 350);
});

test('CSV request contains the fixed report columns and retains the active filters', async () => {
  let request;
  const element = dashboard({ async get(options) { request = options; return { response: { ok: false } }; } });
  element.state.attention = 'missingTitle';
  element.state.search = 'News & events';
  await element.exportCsv();
  const query = new URL(request.url, 'https://example.test').searchParams;
  assert.equal(query.get('columns'), 'id,title,path,lastEdited,contentType,review,url');
  assert.equal(query.get('attention'), 'missingTitle');
  assert.equal(query.get('search'), 'News & events');
});

test('redraw restores a chart control by type and state without stealing newer focus', () => {
  const element = dashboard();
  const attributes = { 'data-type': 'News " & events', 'data-state': 'published' };
  const oldButton = { tagName: 'BUTTON', isConnected: true, matches: () => true, getAttribute: name => attributes[name] ?? null };
  element.shadowRoot.activeElement = oldButton;
  const focus = element.captureFocus();
  oldButton.isConnected = false;
  element.shadowRoot.activeElement = null;
  let restored = 0;
  const replacement = { tagName: 'BUTTON', getAttribute: name => attributes[name] ?? null, focus() { restored++; } };
  const wrongState = { ...replacement, getAttribute: name => name === 'data-state' ? 'unpublished' : attributes[name] ?? null, focus() { throw new Error('Wrong publication state'); } };
  element.shadowRoot.querySelectorAll = () => [wrongState, replacement];
  element.restoreFocus(focus);
  assert.equal(restored, 1);
  element.shadowRoot.activeElement = { id: 'search' };
  element.restoreFocus(focus);
  assert.equal(restored, 1);
});

test('redraw moves focus to the results summary when a focused row disappears', () => {
  const element = dashboard();
  element.shadowRoot.querySelectorAll = () => [];
  let focused = false;
  element.$('#range').focus = () => { focused = true; };
  element.restoreFocus({ element: { isConnected: false }, tagName: 'A', attributes: [['href', '/removed']] });
  assert.equal(focused, true);
});

test('chart filters expose selected states and retain readable names and counts', () => {
  const element = dashboard();
  element.state.contentType = 'Article';
  element.state.publicationState = 'live';
  const chart = element.typeChart([{ contentType: 'Article', published: 1000, unpublished: 1 }]);
  assert.ok(chart.includes('data-state="published" aria-pressed="true"'));
  assert.ok(chart.includes('data-state="unpublished" aria-pressed="false"'));
  assert.ok(chart.includes('aria-label="Article: Unpublished 1"'));
  assert.ok(!chart.includes('Teal:'));
  assert.ok(!element.sectionChart([{ id: 1, name: 'Empty', count: 0 }]).includes('NaN'));
});
