/* Sloplicker — dashboard/dashboard.js: analytics, settings and diagnostics. */
(function () {
  'use strict';
  const SF = globalThis.SF;
  const A = SF.analytics;
  const C = globalThis.SFCharts;
  const K = SF.KEYS;
  const $ = (id) => document.getElementById(id);
  const num = (n) => Number(n || 0).toLocaleString();
  const send = (msg) => chrome.runtime.sendMessage(msg);

  function h(tag, cls, text, parent) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }

  let settings = SF.withDefaults(null);
  let model = SF.personal.empty();
  let days = {};
  let gran = 'day';
  let current = 'analytics';
  let lastStatsSig = '';
  const GRAN = { day: { count: 30, note: 'Last 30 days' }, week: { count: 12, note: 'Last 12 weeks' }, month: { count: 12, note: 'Last 12 months' } };

  /* ───────────── tabs ───────────── */
  function showTab() {
    const want = (location.hash || '#analytics').slice(1);
    current = ['analytics', 'settings', 'diagnostics'].indexOf(want) >= 0 ? want : 'analytics';
    for (const t of ['analytics', 'settings', 'diagnostics']) $('tab-' + t).hidden = t !== current;
    document.querySelectorAll('.tabs a').forEach((a) => a.setAttribute('aria-selected', String(a.dataset.tab === current)));
    if (current === 'analytics') { lastStatsSig = ''; refreshAnalytics(); }
    if (current === 'settings') { renderSettings(); refreshAI(); }
    if (current === 'diagnostics') refreshDiagnostics();
  }

  /* ───────────── analytics ───────────── */
  function fillTable(id, rows) {
    const body = $(id).querySelector('tbody');
    body.textContent = '';
    for (const r of rows) {
      const tr = h('tr', null, null, body);
      for (const c of r) h('td', null, c, tr);
    }
  }

  function pctText(t) { return t.scanned ? t.pct.toFixed(1) + '%' : '–'; }

  function renderAnalytics() {
    const now = Date.now();
    const g = GRAN[gran];
    const series = A.series(days, gran, g.count, now);
    const range = A.emptyDay();
    for (const r of series) A.add(range, r);
    range.pct = range.scanned ? (range.flagged / range.scanned) * 100 : 0;
    const all = A.totals(days);

    document.querySelectorAll('#gran button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.gran === gran)));
    $('rangeNote').textContent = g.note;
    $('tScanned').textContent = num(range.scanned);
    $('tScannedAll').textContent = num(all.scanned) + ' all time';
    $('tFlagged').textContent = num(range.flagged);
    $('tFlaggedPct').textContent = range.scanned ? range.pct.toFixed(1) + '% of scanned posts' : 'no posts yet';
    $('tHidden').textContent = num(range.hidden);
    $('tFp').textContent = num(range.fp);
    $('tSlop').textContent = num(range.slop) + ' marked as slop by you';

    C.stacked($('chartStack'), series);
    C.line($('chartLine'), series);
    C.histogram($('chartHist'), range.hist);
    C.bands($('chartBands'), range.bands, SF.BANDS.map((b) => b.label + ' (' + b.min + '–' + b.max + ')'));
    C.ranked($('topWriting'), A.topPatterns(range.patterns, (d) => d.cat !== 'farming', 8), 'No writing patterns detected in this period yet.');
    C.ranked($('topFarming'), A.topPatterns(range.patterns, (d) => d.cat === 'farming', 8), 'No engagement-farming phrases detected in this period yet.');

    const today = A.dayKey(now);
    const back = (n) => A.dayKey(now - n * 864e5);
    const periods = [
      ['Today', A.totals(days, today, today)],
      ['Last 7 days', A.totals(days, back(6), today)],
      ['Last 30 days', A.totals(days, back(29), today)],
      ['All time', all]
    ];
    fillTable('periodTable', periods.map(([name, t]) => [name, num(t.scanned), num(t.flagged), pctText(t), num(t.hidden)]));
    fillTable('seriesTable', series.slice().reverse().map((r) => [r.label, num(r.scanned), num(r.flagged), pctText(r), num(r.hidden)]));
    const names = { original: 'Original posts', reply: 'Replies', quote: 'Quote posts', repost: 'Reposts' };
    fillTable('typeTable', A.TYPES.map((t) => [names[t], num(range.types[t]), range.scanned ? ((range.types[t] / range.scanned) * 100).toFixed(1) + '%' : '–']));
  }

  async function refreshAnalytics() {
    try {
      const s = await send({ type: 'getStats' });
      if (!s || s.error) return;
      const sig = JSON.stringify(s.all) + gran + A.dayKey(Date.now());
      if (sig === lastStatsSig) return;
      lastStatsSig = sig;
      days = s.days || {};
      renderAnalytics();
    } catch (e) { /* background asleep; next tick retries */ }
  }

  async function exportData(format) {
    const r = await send({ type: 'export', format });
    if (!r || !r.data) return;
    const blob = new Blob([r.data], { type: format === 'csv' ? 'text/csv' : 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sloplicker-analytics-' + A.dayKey(Date.now()) + '.' + format;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ───────────── settings ───────────── */
  function save(patch) {
    settings = SF.withDefaults(Object.assign({}, settings, patch));
    const out = {}; out[K.settings] = settings;
    return chrome.storage.local.set(out);
  }

  function renderSettings() {
    $('sEnabled').checked = settings.enabled;
    const seg = $('sMode');
    seg.textContent = '';
    for (const m of SF.MODES) {
      const b = h('button', null, m.label, seg);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(settings.mode === m.key));
      b.addEventListener('click', () => save({ mode: m.key }).then(renderSettings));
    }
    $('sModeHint').textContent = SF.MODES.find((m) => m.key === settings.mode).hint;
    $('sSens').value = settings.sensitivity;
    $('sSensVal').textContent = settings.sensitivity + ' / 100';
    $('sThresh').value = settings.hideThreshold;
    $('sThreshVal').textContent = 'score ≥ ' + settings.hideThreshold;
    $('sGone').checked = settings.hideCompletely;
    $('sBadge').value = settings.badgePosition;
    $('sAi').checked = settings.aiAssist;

    const pl = $('phraseList');
    pl.textContent = '';
    settings.customPhrases.forEach((p, i) => {
      const li = h('li', null, null, pl);
      h('code', 'grow', p.pattern, li);
      h('span', 'muted small', 'weight ' + p.weight, li);
      const rm = h('button', 'btn sm', 'Remove', li);
      rm.type = 'button';
      rm.addEventListener('click', () => save({ customPhrases: settings.customPhrases.filter((_, j) => j !== i) }).then(renderSettings));
    });
    if (!settings.customPhrases.length) h('li', 'muted small', 'No custom phrases yet.', pl);

    const wl = $('wlList');
    wl.textContent = '';
    for (const handle of settings.whitelist) {
      const chip = h('span', 'chip', '@' + handle, wl);
      const rm = h('button', null, '×', chip);
      rm.type = 'button';
      rm.setAttribute('aria-label', 'Remove @' + handle);
      rm.addEventListener('click', () => save({ whitelist: settings.whitelist.filter((x) => x !== handle) }).then(renderSettings));
    }
    if (!settings.whitelist.length) h('span', 'muted small', 'No trusted accounts yet.', wl);

    const n = (model && model.n) || 0;
    $('learnSummary').textContent = n
      ? 'Learned from ' + n + ' verdict' + (n === 1 ? '' : 's') + ': ' + (model.pos || 0) + ' marked as slop, ' + (model.neg || 0) + ' marked as not slop.'
      : 'No feedback yet.';
    const ll = $('learnList');
    ll.textContent = '';
    for (const row of SF.personal.summary(model, 6)) {
      if (Math.abs(row.weight) < 0.05) continue;
      const li = h('li', null, null, ll);
      h('span', 'grow', SF.describeIndicator(row.id).label, li);
      h('span', 'muted small', row.weight > 0 ? 'counts more for you' : 'counts less for you', li);
    }
  }

  async function refreshAI() {
    const out = $('aiStatus');
    out.textContent = 'Checking the on-device model…';
    let r = null;
    try { r = await send({ type: 'aiStatus' }); } catch (e) { r = null; }
    const map = {
      available: 'Model is installed and ready.',
      downloadable: 'Model is supported but not downloaded yet. Chrome downloads it the first time it is used.',
      downloading: 'Model is downloading.',
      unavailable: 'Not available in this browser. Heuristic scoring is used on its own.',
      unsupported: 'Not available in this browser. Heuristic scoring is used on its own.'
    };
    out.textContent = (r && map[r.status]) || 'Not available in this browser. Heuristic scoring is used on its own.';
    out.className = 'small ' + (r && r.status === 'available' ? '' : 'muted');
  }

  function wireSettings() {
    $('sEnabled').addEventListener('change', (e) => save({ enabled: e.target.checked }));
    $('sSens').addEventListener('input', (e) => { $('sSensVal').textContent = e.target.value + ' / 100'; });
    $('sSens').addEventListener('change', (e) => save({ sensitivity: +e.target.value }));
    $('sThresh').addEventListener('input', (e) => { $('sThreshVal').textContent = 'score ≥ ' + e.target.value; });
    $('sThresh').addEventListener('change', (e) => save({ hideThreshold: +e.target.value }));
    $('sGone').addEventListener('change', (e) => save({ hideCompletely: e.target.checked }));
    $('sBadge').addEventListener('change', (e) => save({ badgePosition: e.target.value }));
    $('sAi').addEventListener('change', (e) => save({ aiAssist: e.target.checked }).then(refreshAI));

    $('phraseForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('phraseError');
      err.hidden = true;
      const v = $('phraseInput').value.trim();
      if (!v) return;
      const m = v.match(/^\/(.+)\/([a-z]*)$/i);
      if (m) {
        try { new RegExp(m[1], 'gi'); } catch (ex) { err.textContent = 'That regular expression is not valid: ' + ex.message; err.hidden = false; return; }
      } else if (v.length < 3) { err.textContent = 'Use at least 3 characters.'; err.hidden = false; return; }
      if (settings.customPhrases.some((p) => p.pattern === v)) { err.textContent = 'That phrase is already in your list.'; err.hidden = false; return; }
      if (settings.customPhrases.length >= 200) { err.textContent = 'You can keep up to 200 phrases.'; err.hidden = false; return; }
      save({ customPhrases: settings.customPhrases.concat([{ pattern: v, weight: +$('phraseWeight').value }]) }).then(() => { $('phraseInput').value = ''; renderSettings(); });
    });

    $('wlForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const hdl = SF.cleanHandle($('wlInput').value);
      if (!hdl || !/^[a-z0-9_]{1,30}$/.test(hdl)) return;
      const list = settings.whitelist.indexOf(hdl) >= 0 ? settings.whitelist : settings.whitelist.concat([hdl]);
      save({ whitelist: list }).then(() => { $('wlInput').value = ''; renderSettings(); });
    });

    $('resetModel').addEventListener('click', () => {
      if (confirm('Forget everything Sloplicker has learned from your feedback?')) send({ type: 'resetModel' });
    });
    $('resetPrefs').addEventListener('click', () => {
      if (confirm('Restore default settings and remove your phrases and trusted accounts?')) send({ type: 'resetPreferences' });
    });
    $('resetAnalytics').addEventListener('click', () => {
      if (confirm('Clear all analytics? This cannot be undone.')) send({ type: 'resetAnalytics' }).then(() => { lastStatsSig = ''; });
    });
    $('resetAll').addEventListener('click', () => {
      if (confirm('Reset settings, learned feedback and analytics? This cannot be undone.')) send({ type: 'resetAll' }).then(() => { lastStatsSig = ''; });
    });
  }

  /* ───────────── diagnostics ───────────── */
  function ago(ts) {
    if (!ts) return 'never';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 2) return 'just now';
    if (s < 60) return s + ' s ago';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    return new Date(ts).toLocaleString();
  }

  function state(parent, cls, text) {
    const s = h('span', 'state', null, parent);
    h('span', 'status-dot ' + cls, null, s);
    h('span', null, text, s);
  }

  function kv(body, key, build) {
    const tr = h('tr', null, null, body);
    h('td', null, key, tr);
    const td = h('td', null, null, tr);
    if (typeof build === 'function') build(td); else td.textContent = build;
  }

  async function refreshDiagnostics() {
    const body = $('dGlobal').querySelector('tbody');
    let d = null, err = null;
    try { d = await send({ type: 'diagnostics' }); if (d && d.error) { err = d.error; d = null; } } catch (e) { err = String(e.message || e); }
    body.textContent = '';
    const tabsBox = $('dTabs');
    tabsBox.textContent = '';
    if (!d) {
      kv(body, 'Background service worker', (td) => state(td, 'bad', 'Not responding' + (err ? ' (' + err + ')' : '')));
      return;
    }
    kv(body, 'Extension version', d.version + ' · engine ' + d.engine + ' · ' + d.patterns + ' pattern families');
    kv(body, 'Background service worker', (td) => state(td, 'ok', 'Responding'));
    kv(body, 'Permission to read x.com', (td) => state(td, d.permissionsOk ? 'ok' : 'bad',
      d.permissionsOk ? 'Granted' : 'Missing. Site access is restricted, so posts cannot be scanned.'));
    $('dGrant').hidden = d.permissionsOk;
    const connected = d.tabs.filter((t) => t.connected).length;
    kv(body, 'Open X tabs', (td) => state(td, !d.tabs.length ? '' : connected === d.tabs.length ? 'ok' : 'warn',
      !d.tabs.length ? 'None open. Open x.com to see live status.' : connected + ' of ' + d.tabs.length + ' connected'));
    kv(body, 'Unique posts tracked for de-duplication', num(d.uniquePostsTracked));
    kv(body, 'Local storage used', d.storageBytes == null ? 'unknown' : (d.storageBytes / 1024).toFixed(0) + ' KB');

    for (const t of d.tabs) {
      const card = h('section', 'card tabcard', null, tabsBox);
      const title = h('h3', null, null, card);
      h('span', 'status-dot ' + (t.connected ? 'ok' : 'bad'), null, title);
      h('span', null, 'x.com' + (t.path || '/'), title);
      const tb = h('tbody', null, null, h('table', 'table kv', null, card));
      if (!t.connected) {
        kv(tb, 'Content script', (td) => state(td, 'bad', 'Not active in this tab. Press Reconnect, or reload the tab.'));
        continue;
      }
      const g = t.diag;
      kv(tb, 'Content script', (td) => state(td, 'ok', 'Active' + (g.enabled ? '' : ' (extension is switched off)')));
      kv(tb, 'Page type', g.pageType + ' · mode: ' + g.mode);
      kv(tb, 'X timeline found', (td) => state(td, g.timelineFound ? 'ok' : 'warn', g.timelineFound ? 'Yes' : 'Not found on this page'));
      kv(tb, 'Posts on screen now', num(g.articlesInDom));
      kv(tb, 'Posts discovered this session', num(g.discovered));
      kv(tb, 'Posts classified', num(g.classified));
      kv(tb, 'Last successful scan', ago(g.lastScan) + (g.lastScan ? ' · took ' + g.lastScanMs + ' ms' : ''));
      kv(tb, 'Analytics link to background', (td) => state(td, g.backgroundOk === false ? 'bad' : g.backgroundOk ? 'ok' : '',
        g.backgroundOk === false ? 'Failing' : g.backgroundOk ? 'Working' : 'No reports sent yet'));
      kv(tb, 'Classification errors', (td) => state(td, g.errors.length ? 'bad' : 'ok', g.errors.length ? g.errors.length + ' recent' : 'None'));
      if (g.errors.length) {
        const ul = h('ul', 'errlist', null, card);
        for (const e of g.errors) h('li', null, new Date(e.t).toLocaleTimeString() + ' — ' + e.msg, ul);
      }
    }
  }

  function wireDiagnostics() {
    const note = (t) => { $('dAction').textContent = t; };
    $('dRescan').addEventListener('click', async () => {
      note('Rescanning…');
      const r = await send({ type: 'rescan' });
      note(r && !r.error ? 'Rescanned ' + r.rescanned + ' of ' + r.tabs + ' X tab(s).' : 'Rescan failed.');
      refreshDiagnostics();
    });
    $('dReconnect').addEventListener('click', async () => {
      note('Reconnecting…');
      const r = await send({ type: 'reconnect' });
      note(r && r.tabs ? (r.tabs.length ? r.tabs.map((t) => 'tab ' + t.tabId + ': ' + t.status).join(' · ') : 'No X tabs are open.') : 'Reconnect failed.');
      setTimeout(refreshDiagnostics, 600);
    });
    $('dGrant').addEventListener('click', async () => {
      try { await chrome.permissions.request({ origins: SF.X_ORIGINS }); } catch (e) { /* user dismissed */ }
      refreshDiagnostics();
    });
  }

  /* ───────────── boot ───────────── */
  document.querySelectorAll('#gran button').forEach((b) => b.addEventListener('click', () => { gran = b.dataset.gran; lastStatsSig = ''; refreshAnalytics(); }));
  $('exportCsv').addEventListener('click', () => exportData('csv'));
  $('exportJson').addEventListener('click', () => exportData('json'));
  wireSettings();
  wireDiagnostics();
  window.addEventListener('hashchange', showTab);
  let resizeTimer = null;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (current === 'analytics') renderAnalytics(); }, 150); });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[K.settings]) settings = SF.withDefaults(changes[K.settings].newValue);
    if (changes[K.model]) model = changes[K.model].newValue || SF.personal.empty();
    if ((changes[K.settings] || changes[K.model]) && current === 'settings') renderSettings();
  });

  chrome.storage.local.get([K.settings, K.model]).then((s) => {
    settings = SF.withDefaults(s[K.settings]);
    model = s[K.model] || SF.personal.empty();
    showTab();
    setInterval(() => {
      if (document.hidden) return;
      if (current === 'analytics') refreshAnalytics();
      if (current === 'diagnostics') refreshDiagnostics();
    }, 3000);
  });
})();
