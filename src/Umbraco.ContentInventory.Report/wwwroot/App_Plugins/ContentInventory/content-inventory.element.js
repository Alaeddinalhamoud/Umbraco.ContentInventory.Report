import { UmbElementMixin } from '@umbraco-cms/backoffice/element-api';
import { umbHttpClient } from '@umbraco-cms/backoffice/http-client';
import { escapeHtml as html, safeUrl, reportQuery, formatDate, restoreView, saveView, reportColumns } from './content-inventory.helpers.js?v=12';

const api = '/umbraco/content-inventory/api/v1';
const security = [{ scheme: 'bearer', type: 'http' }];
const editAgeLabels = ['0–30 days', '31–90 days', '91–365 days', 'Over a year'];
const sectionColors = ['var(--uui-color-default, #283a97)', 'var(--uui-color-positive, #0b8152)', 'var(--uui-color-warning, #fad634)', 'var(--uui-color-danger, #df2a5d)', 'var(--uui-color-interactive, #1b264f)', 'var(--uui-palette-chamoisee, #9d8057)'];
const icons = {
  filter: '<path d="M4 4h16l-6 7v7l-4 2v-9Z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  warning: '<path d="m12 3 10 18H2Z"/><path d="M12 9v5m0 3h.01"/>',
  history: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7M12 7v5l3 2"/>',
  sort: '<path d="M8 4v16m-4-4 4 4 4-4M15 5h6m-6 5h4m-4 5h2"/>',
  hash: '<path d="m9 3-2 18M17 3l-2 18M4 9h17M3 15h17"/>',
  path: '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="19" r="2"/><path d="M6 7v6a6 6 0 0 0 6 6h4M6 13h12"/>',
  link: '<path d="m10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 1 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="m16 3 5 5-12 12-6 1 1-6Zm-2 2 5 5"/>',
  minus: '<path d="M5 12h14"/>',
  document: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  refresh: '<path d="M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6M4 14a8 8 0 0 0 14 4l3-3m0 6v-6h-6"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  arrow: '<path d="M7 17 17 7M7 7h10v10"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;

export default class ContentInventoryElement extends UmbElementMixin(HTMLElement) {
  state = { page: 1, pageSize: 50, search: '', contentType: '', published: '', publicationState: '', attention: '', change: '', editAge: '', section: '', sortBy: 'lastEdited', direction: 'desc' };
  result;
  requestNumber = 0;
  pollTimer;
  searchTimer;
  abort;

  constructor() { super(); this.attachShadow({ mode: 'open' }); }

  connectedCallback() {
    super.connectedCallback();
    this.shadowRoot.innerHTML = `<link rel="stylesheet" href="/App_Plugins/ContentInventory/content-inventory.css?v=35">
      <section class="inventory" aria-label="Content inventory">
        <button id="skip-results" class="skip-link button" type="button">Skip to report results</button>
        <header class="hero"><div class="hero-icon">${icon('document')}</div>
          <div class="intro"><span class="eyebrow">CONTENT MANAGEMENT</span><h1>Content inventory</h1><p>A clear view of your pages and where they live.</p></div>
          <div class="actions"><button id="export" class="button" title="Export all matching pages" disabled>${icon('download')}Export CSV</button><button id="refresh" class="button primary">${icon('refresh')}Refresh report</button></div>
        </header>
        <div class="status" id="status" role="status" aria-live="polite" aria-atomic="true">Loading content inventory…</div>
        <section class="insights" aria-labelledby="overview-heading">
          <header class="insights-heading"><div><span class="eyebrow">CONTENT HEALTH</span><h2 id="overview-heading">Content at a glance</h2></div><span class="subtle">Matches your active filters</span></header>
          <div class="stats" id="stats"></div>
        </section>
        <section id="changes" class="changes" aria-label="Changes since previous scan"></section>
        <section class="filters" aria-labelledby="filters-heading">
          <header class="filters-head"><h2 id="filters-heading">${icon('filter')}Find content</h2><button id="clear" type="button" class="text-button">Clear filters</button></header>
          <form class="toolbar" id="filters" role="search">
            <label class="search"><span>Search content</span><div class="input-wrap">${icon('search')}<input id="search" type="search" placeholder="Title, ID, path or URL" autocomplete="off"></div></label>
            <label><span class="filter-label">${icon('layers')}Content type</span><select id="contentType"><option value="">All content types</option></select></label>
            <label><span class="filter-label">${icon('check')}Publication status</span><select id="publicationState"><option value="">All statuses</option><option value="live">All published</option><option value="published">Published, no pending changes</option><option value="pending">Published with pending changes</option><option value="unpublished">Unpublished</option></select></label>
            <label><span class="filter-label">${icon('warning')}Needs attention</span><select id="attention"><option value="">All pages</option><option value="any">Any review candidate</option><option value="stale">Published, not edited in over a year</option><option value="missingTitle">Missing Title field</option><option value="missingUrl">Published without a public URL</option></select></label>
            <label><span class="filter-label">${icon('history')}Changes since previous scan</span><select id="change"><option value="">Current pages</option><option value="added">Added</option><option value="updated">Updated</option><option value="newlyUnpublished">Newly unpublished</option><option value="removed">Removed (administrators)</option><option value="unchanged">Unchanged</option></select></label>
            <label><span class="filter-label">${icon('clock')}Time since last edit</span><select id="editAge"><option value="">Any time</option>${editAgeLabels.map((label, index) => `<option value="${index}">${label}</option>`).join('')}</select></label>
            <label><span class="filter-label">${icon('sort')}Sort by</span><select id="sort"><option value="lastEdited:desc">Last edited, newest</option><option value="lastEdited:asc">Last edited, oldest</option><option value="title:asc">Title, A–Z</option><option value="title:desc">Title, Z–A</option><option value="treeOrder:asc">Content tree order</option><option value="path:asc">Content path</option><option value="contentType:asc">Content type</option><option value="id:asc">ID</option></select></label>
          </form>
        </section>
        <main class="content">
          <p id="range" class="summary" tabindex="-1" role="status" aria-live="polite" aria-atomic="true"></p>
          <div id="content" tabindex="-1" aria-busy="true"><div class="empty">Loading pages…</div></div>
          <nav class="pager" aria-label="Report pages"><button id="previous" class="button" disabled>Previous</button><span id="page" class="page"></span><button id="next" class="button" disabled>Next</button><label class="size">Rows per page <select id="size"><option>25</option><option selected>50</option><option>100</option><option>250</option></select></label></nav>
        </main>
        <p class="subtle">Titles use the Title field, with the content name as a fallback. Dates use your local time. Review candidates may be intentional: some content types have no Title field or public URL.</p>
        <footer class="package-footer">
          <span>Umbraco Content Inventory Report</span>
          <span aria-hidden="true">·</span>
          <a href="https://github.com/Alaeddinalhamoud/Umbraco.ContentInventory.Report" target="_blank" rel="noopener noreferrer">GitHub repository<span class="sr-only"> (opens in a new tab)</span></a>
          <span aria-hidden="true">·</span>
          <span>v1.0.0</span>
          <p class="author-credit">Made with ❤️ by <a href="https://uk.linkedin.com/in/alaeddin-alhamoud" target="_blank" rel="noopener noreferrer">Alaeddin Alhamoud<span class="sr-only"> (opens in a new tab)</span></a></p>
        </footer>
      </section>`;
    this.state = restoreView(this.state);
    this.bind();
    for (const key of ['search', 'contentType', 'publicationState', 'attention', 'change', 'editAge']) {
      if (key !== 'contentType') this.$('#' + key).value = this.state[key];
    }
    this.$('#sort').value = this.state.sortBy + ':' + this.state.direction;
    this.$('#size').value = this.state.pageSize;
    void this.load();
  }

  disconnectedCallback() {
    clearTimeout(this.pollTimer); clearTimeout(this.searchTimer); this.abort?.abort();
    super.disconnectedCallback();
  }

  $(selector) { return this.shadowRoot.querySelector(selector); }

  bind() {
    this.$('#skip-results').addEventListener('click', () => (this.$('.table-wrap') ?? this.$('#content')).focus());
    this.$('#filters').addEventListener('submit', event => event.preventDefault());
    this.$('#changes').addEventListener('click', event => {
      const button = event.target.closest('[data-change]');
      if (!button) return;
      clearTimeout(this.searchTimer);
      this.state.change = this.state.change === button.dataset.change ? '' : button.dataset.change;
      this.$('#change').value = this.state.change;
      this.state.page = 1;
      void this.load();
    });
    this.$('#stats').addEventListener('click', event => {
      const age = event.target.closest('[data-age]');
      const type = event.target.closest('[data-type]');
      if (age || type) {
        clearTimeout(this.searchTimer);
        if (age) {
          this.state.editAge = this.state.editAge === age.dataset.age ? '' : age.dataset.age;
          this.$('#editAge').value = this.state.editAge;
        } else {
          this.state.contentType = type.dataset.type;
          this.state.publicationState = type.dataset.state === 'published' ? 'live' : 'unpublished';
          this.state.published = '';
          this.$('#contentType').value = this.state.contentType;
          this.$('#publicationState').value = this.state.publicationState;
        }
        this.state.page = 1;
        void this.load();
        return;
      }
      const section = event.target.closest('[data-section]');
      if (section) {
        clearTimeout(this.searchTimer);
        const id = section.dataset.section;
        this.state.section = this.state.section === id ? '' : id;
        this.state.page = 1;
        void this.load();
        return;
      }
    });
    this.$('#search').addEventListener('input', event => {
      this.state.search = event.target.value;
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => { this.state.page = 1; void this.load(); }, 300);
    });
    for (const key of ['contentType', 'publicationState', 'attention', 'change', 'editAge']) this.$(`#${key}`).addEventListener('change', event => {
      clearTimeout(this.searchTimer);
      this.state[key] = event.target.value; this.state.published = ''; this.state.page = 1; void this.load();
    });
    this.$('#sort').addEventListener('change', event => {
      [this.state.sortBy, this.state.direction] = event.target.value.split(':'); this.state.page = 1; void this.load();
    });
    this.$('#size').addEventListener('change', event => { this.state.pageSize = Number(event.target.value); this.state.page = 1; void this.load(); });
    this.$('#previous').addEventListener('click', () => { this.state.page--; void this.load(); });
    this.$('#next').addEventListener('click', () => { this.state.page++; void this.load(); });
    this.$('#clear').addEventListener('click', () => {
      clearTimeout(this.searchTimer);
      Object.assign(this.state, { search: '', contentType: '', published: '', publicationState: '', attention: '', change: '', editAge: '', section: '', page: 1 });
      for (const key of ['search', 'contentType', 'publicationState', 'attention', 'change', 'editAge']) this.$(`#${key}`).value = '';
      void this.load();
    });
    this.$('#refresh').addEventListener('click', () => void this.refresh());
    this.$('#export').addEventListener('click', () => void this.exportCsv());
  }

  async load() {
    clearTimeout(this.pollTimer);
    saveView(this.state);
    this.abort?.abort(); this.abort = new AbortController();
    const request = ++this.requestNumber;
    this.$('#content').setAttribute('aria-busy', 'true');
    try {
      const response = await umbHttpClient.get({ url: `${api}/report?${reportQuery(this.state)}`, security, signal: this.abort.signal });
      if (!this.isConnected || request !== this.requestNumber) return;
      if (!response.response?.ok || !response.data) throw new Error(response.response?.status === 403 ? 'You do not have permission to view this content report.' : 'Unable to load the content report. Try Refresh report.');
      this.result = response.data;
      this.state.page = this.result.page;
      saveView(this.state);
      this.renderResult();
      if (this.result.status.isRefreshing) this.pollTimer = setTimeout(() => void this.load(), 2500);
    } catch (error) {
      if (!this.isConnected || request !== this.requestNumber || error.name === 'AbortError') return;
      this.showStatus(error.message || 'Unable to load the content report.', true);
      this.$('#refresh').disabled = false;
      this.$('#refresh').innerHTML = `${icon('refresh')}Refresh report`;
      if (!this.result) this.$('#content').innerHTML = '<div class="empty">The report could not be loaded. Select Refresh report to try again.</div>';
    } finally {
      if (this.isConnected && request === this.requestNumber) this.$('#content').setAttribute('aria-busy', 'false');
    }
  }

  captureFocus() {
    const element = this.shadowRoot.activeElement;
    if (!element?.matches('button[data-age], button[data-type], button[data-section], button[data-change], .table-wrap, .table-wrap a')) return null;
    const attributes = ['data-age', 'data-type', 'data-state', 'data-section', 'data-change', 'href'];
    return { element, tagName: element.tagName, attributes: attributes.map(name => [name, element.getAttribute(name)]) };
  }

  restoreFocus(focus) {
    // Only replace focus lost by our redraw; never override a user's newer focus.
    if (!focus || focus.element.isConnected || this.shadowRoot.activeElement) return;
    const candidates = this.shadowRoot.querySelectorAll('button[data-age], button[data-type], button[data-section], button[data-change], .table-wrap, .table-wrap a');
    const replacement = [...candidates].find(element => element.tagName === focus.tagName &&
      focus.attributes.every(([name, value]) => element.getAttribute(name) === value));
    (replacement ?? this.$('#range')).focus({ preventScroll: true });
  }

  renderResult() {
    const focus = this.captureFocus();
    const data = this.result;
    const status = data.status;
    const ready = Boolean(status.generatedAt);
    this.showStatus(status.error || (status.isRefreshing ? `Refreshing report · ${status.scanned.toLocaleString()} pages scanned${ready ? ' · Showing the previous report' : ''}` : `Report updated ${formatDate(status.generatedAt)}`), Boolean(status.error));
    this.$('#refresh').disabled = status.isRefreshing;
    this.$('#refresh').innerHTML = `${icon('refresh')}${status.isRefreshing ? 'Refreshing…' : 'Refresh report'}`;
    this.$('#export').disabled = !ready;
    const stats = [
      ['document', 'MATCHING PAGES', data.total, ''],
      ['check', 'PUBLISHED', data.published, 'green'],
      ['clock', 'UNPUBLISHED', data.unpublished, 'amber'],
      ['person', 'CONTENT TYPES', data.matchingContentTypes, 'blue']
    ];
    const cards = stats.map(([symbol, label, count, tone]) => `<div class="stat ${tone}"><div><span>${label}</span><strong>${count.toLocaleString()}</strong>${label === 'PUBLISHED' ? `<small>${data.pendingChanges.toLocaleString()} with pending changes</small>` : ''}</div><i>${icon(symbol)}</i></div>`).join('');
    this.$('#stats').innerHTML = cards + this.publicationChart(data.published, data.unpublished)
      + this.sectionChart(data.sections) + this.typeChart(data.publicationByType) + this.ageChart(data.editAgeCounts);
    this.renderChanges(data);
    this.options('contentType', data.contentTypes, 'All content types');
    this.renderTable();
    const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
    this.$('#range').textContent = data.total ? `Showing ${((data.page - 1) * data.pageSize + 1).toLocaleString()}–${Math.min(data.page * data.pageSize, data.total).toLocaleString()} of ${data.total.toLocaleString()} pages` : '0 pages';
    this.$('#page').textContent = `Page ${data.page} of ${pages}`;
    this.$('#previous').disabled = data.page <= 1;
    this.$('#next').disabled = data.page >= pages;
    this.restoreFocus(focus);
  }

  publicationChart(published, unpublished) {
    const total = published + unpublished;
    const share = total ? published / total : 0;
    const percent = share.toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 1 });

    return `<section class="publication publication-status" aria-labelledby="publication-heading">
      <div class="publication-pie" aria-hidden="true">
        <svg viewBox="0 0 160 160" fill="none" stroke-width="22">
          <circle cx="80" cy="80" r="64" stroke="var(--uui-color-border, #d8d7d9)" />
          ${total ? `<circle cx="80" cy="80" r="64" pathLength="100" stroke="var(--unpublished-color)" />${published ? `<circle cx="80" cy="80" r="64" pathLength="100" stroke="var(--published-color)" stroke-dasharray="${share * 100} ${100 - share * 100}" />` : ''}${published && unpublished ? [0, share * 360].map(angle => `<path d="M131 80H157" stroke="var(--uui-color-surface, #fff)" stroke-width="3" transform="rotate(${angle} 80 80)" />`).join('') : ''}` : ''}
        </svg>
        <div class="publication-pie-centre"><strong>${total.toLocaleString()}</strong><span>Matching pages</span></div>
      </div>
      <div class="publication-details">
        <h2 id="publication-heading">Publication status</h2>
        <p>${total ? `${percent} of matching pages published` : 'No matching pages to chart'}</p>
        <div class="publication-stacked-bar" aria-hidden="true">
          <span class="published-segment" style="width:${share * 100}%"></span>
          <span class="unpublished-segment" style="width:${total ? unpublished / total * 100 : 0}%"></span>
        </div>
        <dl class="publication-legend">
          <div><dt class="published-key">Published</dt><dd>${published.toLocaleString()} <span class="subtle">(${percent})</span></dd></div>
          <div><dt class="unpublished-key">Unpublished</dt><dd>${unpublished.toLocaleString()} <span class="subtle">(${(total ? unpublished / total : 0).toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 1 })})</span></dd></div>
        </dl>
      </div>
    </section>`;
  }

  sectionChart(sections) {
    const total = sections.reduce((sum, section) => sum + section.count, 0);
    let offset = 0;
    const boundaries = [];
    const slices = sections.map(({ id, count }, index) => {
      if (!count || !total) return '';
      const length = count / total * 100;
      boundaries.push(offset * 3.6);
      const slice = `<circle class="section-slice" cx="80" cy="80" r="64" pathLength="100" data-section="${id}" stroke="${sectionColors[index]}" stroke-dasharray="${length} ${100 - length}" stroke-dashoffset="${-offset}" />`;
      offset += length;
      return slice;
    }).join('');
    const legend = sections.map(({ id, name, count }, index) => {
      const percent = (total ? count / total : 0).toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 1 });
      return `<li><button class="section-key" type="button" data-section="${id}" aria-pressed="${this.state.section === String(id)}">
        <span class="section-swatch" style="--section-color:${sectionColors[index]}" aria-hidden="true"></span>
        <span class="type-name">${html(name)}</span><strong>${count.toLocaleString()}</strong><span class="subtle">${percent}</span>
      </button></li>`;
    }).join('');
    const clear = this.state.section ? '<button type="button" class="text-button" data-section="">Clear section filter</button>' : '';

    return `<section class="publication section-chart" aria-labelledby="section-chart-heading">
      <div class="section-donut" aria-hidden="true">
        <svg viewBox="0 0 160 160" fill="none" stroke-width="22">
          <circle cx="80" cy="80" r="64" stroke="var(--uui-color-border, #d8d7d9)" />${slices}
          ${boundaries.length > 1 ? boundaries.map(angle => `<path d="M131 80H157" stroke="var(--uui-color-surface, #fff)" stroke-width="3" pointer-events="none" transform="rotate(${angle} 80 80)" />`).join('') : ''}
        </svg>
        <div><strong>${total.toLocaleString()}</strong><span>Matching pages</span></div>
      </div>
      <div class="publication-details">
        <h2 id="section-chart-heading">Pages by site section</h2>
        <p>${total ? 'Select a section to filter the report.' : 'No matching pages to chart.'}</p>
        <ul class="section-legend">${legend}</ul>
        ${clear}
      </div>
    </section>`;
  }


  renderChanges(data) {
    const baseline = data.status.previousGeneratedAt;
    const labels = { added: 'Added', updated: 'Updated', newlyUnpublished: 'Newly unpublished', removed: 'Removed' };
    this.$('#changes').innerHTML = '<h2>Changes since previous scan</h2><p class="subtle">' +
      (baseline ? 'Compared with ' + html(formatDate(baseline)) + '. Counts cover all accessible pages, before filters. Newly unpublished pages are also counted as updated. Removed details are available to administrators.' : 'The first scan establishes a baseline. Refresh to compare changes.') +
      '</p>' + (baseline ? '<div class="change-buttons">' + data.changes.map(item =>
        '<button class="button" type="button" data-change="' + item.change + '" aria-pressed="' + (this.state.change === item.change) + '">' + labels[item.change] + ' <strong>' + item.count.toLocaleString() + '</strong></button>').join('') + '</div>' : '');
  }

  reviewBadges(row) {
    const badges = [row.change === 'removed' ? ['Removed · previous scan', 'removed', 'minus'] :
      row.publicationState === 'pending' ? ['Published · pending changes', 'pending', 'edit'] :
      row.published ? ['Published', 'published', 'check'] : ['Unpublished', 'unpublished', 'clock']];
    if (row.missingTitle) badges.push(['Missing Title field', 'review', 'warning']);
    if (row.missingPublicUrl) badges.push(['No public URL', 'review', 'link']);
    if (row.needsAgeReview) badges.push(['Review age: over a year', 'review', 'clock']);
    if (row.change && row.change !== 'removed') {
      const changes = { added: ['Added', 'added', 'plus'], updated: ['Updated', 'updated', 'edit'], unchanged: ['Unchanged', 'unchanged', 'check'] };
      const change = row.newlyUnpublished ? ['Newly unpublished', 'unpublished', 'history'] : changes[row.change];
      if (change) badges.push(change);
    }
    return badges.map(([label, tone, symbol]) => '<span class="draft badge-' + tone + '">' + icon(symbol) + '<span>' + html(label) + '</span></span>').join('');
  }

  typeChart(types) {
    const max = Math.max(1, ...types.map(type => type.published + type.unpublished));
    return '<section class="publication breakdown"><div class="publication-details"><h2>Publication by content type</h2><p>Select a segment to filter by content type and publication status. Published includes pending changes.</p><div class="chart-list">' +
      types.map(type => '<div class="chart-row"><span class="type-name">' + html(type.contentType) + '</span><div class="chart-track">' +
        [['published', type.published, 'Published'], ['unpublished', type.unpublished, 'Unpublished']].map(([state, count, label]) => count ?
          '<button type="button" class="chart-segment ' + state + '-segment" data-type="' + html(type.contentType) + '" data-state="' + state + '" aria-pressed="' + (this.state.contentType === type.contentType && this.state.publicationState === (state === 'published' ? 'live' : 'unpublished')) + '" style="width:' + (count / max * 100) + '%" aria-label="' + html(type.contentType) + ': ' + label + ' ' + count + '" title="' + label + ': ' + count + '">' + count.toLocaleString() + '</button>' : '').join('') +
        '</div><strong>' + (type.published + type.unpublished).toLocaleString() + '</strong></div>').join('') +
      (types.length ? '' : '<p>No matching pages to chart.</p>') + '</div><p>Use the labelled counts for exact totals.</p></div></section>';
  }

  ageChart(counts) {
    const max = Math.max(1, ...counts);
    return '<section class="publication breakdown"><div class="publication-details"><h2>Time since last edit</h2><p>Select an age range to filter the report. Counts ignore the active age filter.</p><div class="chart-list">' +
      counts.map((count, index) => '<button type="button" class="age-row" data-age="' + index + '" aria-pressed="' + (this.state.editAge === String(index)) + '"><span>' + editAgeLabels[index] + '</span><span class="chart-track"><span class="age-fill" style="width:' + count / max * 100 + '%"></span></span><strong>' + count.toLocaleString() + '</strong></button>').join('') +
      '</div></div></section>';
  }

  options(id, values, label) {
    const select = this.$(`#${id}`);
    const choices = this.state[id] && !values.includes(this.state[id]) ? [...values, this.state[id]] : values;
    const signature = JSON.stringify(choices);
    if (select.dataset.options === signature) return;
    select.innerHTML = `<option value="">${label}</option>${choices.map(value => `<option value="${html(value)}">${html(value)}</option>`).join('')}`;
    select.value = this.state[id]; select.dataset.options = signature;
  }

  renderTable() {
    const data = this.result;
    if (!data) return;
    const focus = this.captureFocus();
    const scrollLeft = this.$('.table-wrap')?.scrollLeft ?? 0;
    if (!data.status.generatedAt) {
      this.$('#content').innerHTML = '<div class="empty"><h3>' + (data.status.error ? 'Report unavailable' : 'Building your content inventory') + '</h3><p>' + (data.status.error ? 'Select Refresh report to retry the scan.' : 'You can stay on this page. The report will appear when the scan finishes.') + '</p></div>';
    } else if (!data.items.length) {
      this.$('#content').innerHTML = '<div class="empty"><h3>No pages found</h3><p>Try another search or clear your filters.</p></div>';
    } else {
      const columns = reportColumns;
      const width = column => column.width;
      this.$('#content').innerHTML = '<p id="table-scroll-help" class="subtle table-scroll-hint">For wide tables, scroll horizontally.</p><div class="table-wrap" tabindex="0" role="region" aria-label="Content inventory table" aria-describedby="table-scroll-help"><table class="inventory-table" style="width:' + columns.reduce((sum, column) => sum + width(column), 0) + 'px"><caption class="sr-only">Content inventory</caption><colgroup>' +
        columns.map(column => '<col data-column="' + column.key + '" style="width:' + width(column) + 'px">').join('') + '</colgroup><thead><tr>' +
        columns.map(column => '<th scope="col">' + icon(({ id: 'hash', title: 'document', path: 'path', lastEdited: 'clock', contentType: 'layers', review: 'check', url: 'link' })[column.key]) + '<span class="column-title" title="' + html(column.label) + '">' + html(column.label) + '</span></th>').join('') +
        '</tr></thead><tbody>' + data.items.map(row => this.row(row, columns)).join('') + '</tbody></table></div>';
      this.$('.table-wrap').scrollLeft = scrollLeft;
    }
    this.restoreFocus(focus);
  }

  row(row, columns = reportColumns) {
    return '<tr>' + columns.map(column => '<td class="cell-' + column.key + '">' + this.cell(row, column.key) + '</td>').join('') + '</tr>';
  }

  cell(row, key) {
    const url = safeUrl(row.url);
    const editor = '/umbraco/section/content/workspace/document/edit/' + encodeURIComponent(row.key);
    switch (key) {
      case 'title': return row.change === 'removed' ? html(row.title) : '<a href="' + editor + '">' + html(row.title) + '</a>';
      case 'lastEdited': return '<time datetime="' + html(row.lastEdited) + '">' + html(formatDate(row.lastEdited)) + '</time>';
      case 'generatedAt': return html(formatDate(this.result?.status.generatedAt));
      case 'contentType': return '<span class="type" title="' + html(row.contentTypeAlias) + '">' + html(row.contentType) + '</span>';
      case 'review': return this.reviewBadges(row);
      case 'publicationState': return html(({ published: 'Published', pending: 'Published · pending changes', unpublished: 'Unpublished' })[row.publicationState]);
      case 'missingTitle': case 'needsAgeReview': case 'missingPublicUrl': case 'newlyUnpublished': return row[key] ? 'Yes' : 'No';
      case 'url': return url && row.change !== 'removed' ? '<a href="' + html(url) + '" target="_blank" rel="noopener noreferrer">' + html(row.url) + icon('arrow') + '<span class="sr-only"> (opens in a new tab)</span>' + '</a>' : '<span class="subtle">' + (row.change === 'removed' ? 'Previous scan' : row.published ? 'No public URL' : 'Not published') + '</span>';
      default: return html(row[key]);
    }
  }

  showStatus(message, error = false) {
    this.$('#status').textContent = message;
    this.$('#status').classList.toggle('error', error);
  }

  async refresh() {
    this.$('#refresh').disabled = true;
    try {
      const response = await umbHttpClient.post({ url: `${api}/refresh`, security });
      if (!response.response?.ok) throw new Error('Unable to start the refresh. Please try again.');
      await this.load();
    } catch (error) { if (this.isConnected) this.showStatus(error.message, true); }
    finally { if (this.isConnected && !this.result?.status.isRefreshing) this.$('#refresh').disabled = false; }
  }

  async exportCsv() {
    const button = this.$('#export'); button.disabled = true;
    try {
      const query = reportQuery(this.state);
      query.set('columns', reportColumns.map(column => column.key).join(','));
      const response = await umbHttpClient.get({ url: `${api}/export?${query}`, security, parseAs: 'blob' });
      if (!response.response?.ok || !response.data) throw new Error('Unable to export the report. Please try again.');
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'content-inventory.csv';
      // Keep the backoffice router from treating the blob download as navigation.
      anchor.target = '_blank'; anchor.rel = 'noopener';
      anchor.addEventListener('click', event => event.stopPropagation());
      try {
        document.body.append(anchor); anchor.click();
      } finally {
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) { if (this.isConnected) this.showStatus(error.message, true); }
    finally { if (this.isConnected) button.disabled = !this.result?.status.generatedAt; }
  }
}

customElements.define('cambridge-content-inventory', ContentInventoryElement);
