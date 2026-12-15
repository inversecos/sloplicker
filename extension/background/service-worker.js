/* Sloplicker — background/service-worker.js (Manifest V3)
 * Owns persistent analytics (de-duplicated per post), the feedback model,
 * context-menu actions, diagnostics, reconnect and the optional AI bridge.
 */
if (typeof importScripts === 'function') {
  importScripts(
    '../engine/core.js', '../engine/patterns.js', '../engine/structure.js', '../engine/personal.js', '../engine/scorer.js',
    '../shared/defaults.js', '../shared/analytics.js'
  );
}

(function (root) {
  'use strict';
  const SF = root.SF;
  const chrome = SF.chromeFor('background');
  const A = SF.analytics;
  const K = SF.KEYS;

  /* ───────────── analytics state (lazy-loaded, debounced writes) ───────────── */
  let state = null;
  let loading = null;
  let saveTimer = null;
  let dirtySeen = false;

  function load() {
    if (state) return Promise.resolve(state);
    if (!loading) {
      loading = chrome.storage.local.get([K.analytics, K.seen]).then((s) => {
        state = A.emptyState();
        state.days = (s[K.analytics] && s[K.analytics].days) || {};
        for (const pair of s[K.seen] || []) state.seen.set(pair[0], pair[1]);
        return state;
      });
    }
    return loading;
  }

  function flush() {
    saveTimer = null;
    if (!state) return Promise.resolve();
    const out = {};
    out[K.analytics] = { days: state.days };
    if (dirtySeen) { out[K.seen] = Array.from(state.seen.entries()); dirtySeen = false; }
    return chrome.storage.local.set(out).catch((e) => console.warn('[Sloplicker] save failed', e));
  }

  function scheduleSave() {
    if (!saveTimer) saveTimer = setTimeout(flush, 1500);
  }

  /* ───────────── helpers ───────────── */
  async function getSettings() {
    const s = await chrome.storage.local.get(K.settings);
    return SF.withDefaults(s[K.settings]);
  }

  async function xTabs() {
    try { return await chrome.tabs.query({ url: SF.X_ORIGINS }); } catch (e) { return []; }
  }

  async function pingTab(tabId) {
    try { return await chrome.tabs.sendMessage(tabId, { type: 'diag' }); } catch (e) { return null; }
  }

  async function inject(tabId) {
    await chrome.scripting.insertCSS({ target: { tabId }, files: ['content/content.css'] });
    await chrome.scripting.executeScript({ target: { tabId }, files: SF.CONTENT_FILES });
  }

  /** Make sure every open X tab has a live content script, then rescan. */
  async function reconnect() {
    const tabs = await xTabs();
    const out = [];
    for (const t of tabs) {
      let status = 'rescanned';
      const alive = await pingTab(t.id);
      if (alive) {
        try { await chrome.tabs.sendMessage(t.id, { type: 'rescan' }); } catch (e) { status = 'error: ' + e.message; }
      } else {
        try { await inject(t.id); status = 'injected'; } catch (e) { status = 'error: ' + (e.message || e); }
      }
      out.push({ tabId: t.id, status });
    }
    return { tabs: out };
  }

  async function diagnostics() {
    let permissionsOk = false;
    try { permissionsOk = await chrome.permissions.contains({ origins: SF.X_ORIGINS }); } catch (e) { /* ignore */ }
    const tabs = await xTabs();
    const results = await Promise.all(tabs.map(async (t) => {
      const d = await pingTab(t.id);
      let path = '';
      try { path = new URL(t.url).pathname; } catch (e) { /* ignore */ }
      return { tabId: t.id, path, connected: !!d, diag: d };
    }));
    let bytes = null;
    try { bytes = await chrome.storage.local.getBytesInUse(null); } catch (e) { /* ignore */ }
    await load();
    return {
      permissionsOk, tabs: results, storageBytes: bytes, uniquePostsTracked: state.seen.size,
      version: chrome.runtime.getManifest().version, engine: SF.ENGINE_VERSION, patterns: SF.PATTERNS.length,
      time: Date.now()
    };
  }

  /* ───────────── optional on-device AI (offscreen document) ───────────── */
  let offscreenReady = null;
  function ensureOffscreen() {
    if (!chrome.offscreen) return Promise.reject(new Error('offscreen API unavailable'));
    if (!offscreenReady) {
      offscreenReady = (async () => {
        if (await chrome.offscreen.hasDocument()) return;
        await chrome.offscreen.createDocument({
          url: 'ai/offscreen.html',
          reasons: ['WORKERS'],
          justification: 'Runs the optional on-device language model, which is not exposed to service workers.'
        });
      })().catch((e) => { offscreenReady = null; throw e; });
    }
    return offscreenReady;
  }

  async function ai(type, payload) {
    try {
      await ensureOffscreen();
      const res = await chrome.runtime.sendMessage(Object.assign({ target: 'offscreen', type }, payload || {}));
      return res || { available: false, status: 'no-response' };
    } catch (e) {
      return { available: false, status: 'unsupported', error: String(e.message || e) };
    }
  }

  /* ───────────── message handling ───────────── */
  async function handle(msg, sender) {
    switch (msg.type) {
      case 'report': {
        const s = await load();
        const r = A.record(s, msg.posts, Date.now());
        if (r.added || r.hidden) { dirtySeen = true; scheduleSave(); }
        return r;
      }
      case 'feedback': {
        const st = await chrome.storage.local.get([K.model, K.overrides]);
        const model = st[K.model] || SF.personal.empty();
        const overrides = st[K.overrides] || {};
        const id = String(msg.id);
        if (msg.verdict === 'clear') {
          delete overrides[id];
        } else if (msg.verdict === 'slop' || msg.verdict === 'ok') {
          if (overrides[id] === msg.verdict) return { ok: true, unchanged: true };
          overrides[id] = msg.verdict;
          SF.personal.update(model, (msg.features || []).slice(0, 80), msg.verdict === 'slop' ? 1 : 0);
          const s = await load();
          A.recordFeedback(s, msg.verdict, Date.now());
          scheduleSave();
        }
        const keys = Object.keys(overrides);
        if (keys.length > 3000) for (const k of keys.slice(0, keys.length - 2500)) delete overrides[k];
        const out = {}; out[K.model] = model; out[K.overrides] = overrides;
        await chrome.storage.local.set(out);
        return { ok: true, feedbackCount: model.n };
      }
      case 'getStats': {
        const s = await load();
        const today = A.dayKey(Date.now());
        return { days: s.days, all: A.totals(s.days), today: A.totals(s.days, today, today), uniquePosts: s.seen.size };
      }
      case 'export': {
        const s = await load();
        return { data: msg.format === 'csv' ? A.toCSV(s.days) : A.toJSON(s.days, Date.now()) };
      }
      case 'resetAnalytics': {
        await load();
        state.days = {}; state.seen = new Map(); dirtySeen = true;
        if (saveTimer) clearTimeout(saveTimer);
        await flush();
        return { ok: true };
      }
      case 'resetModel': {
        const out = {}; out[K.model] = SF.personal.empty(); out[K.overrides] = {};
        await chrome.storage.local.set(out);
        return { ok: true };
      }
      case 'resetPreferences': {
        const out = {}; out[K.settings] = Object.assign({}, SF.DEFAULT_SETTINGS);
        await chrome.storage.local.set(out);
        return { ok: true };
      }
      case 'resetAll': {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = null;
        await chrome.storage.local.clear();
        state = A.emptyState(); loading = null; dirtySeen = false;
        return { ok: true };
      }
      case 'diagnostics': return diagnostics();
      case 'reconnect': return reconnect();
      case 'rescan': {
        const tabs = await xTabs();
        let n = 0;
        for (const t of tabs) { try { await chrome.tabs.sendMessage(t.id, { type: 'rescan' }); n++; } catch (e) { /* not connected */ } }
        return { rescanned: n, tabs: tabs.length };
      }
      case 'aiStatus': return ai('ai-status');
      case 'aiClassify': return ai('ai-classify', { text: String(msg.text || '').slice(0, 1500) });
      default: return { error: 'unknown message' };
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.type || msg.target === 'offscreen') return false;
    handle(msg, sender).then(sendResponse, (e) => sendResponse({ error: String((e && e.message) || e) }));
    return true;
  });

  /* ───────────── context menu (works on any post, in any mode) ───────────── */
  function createMenus() {
    if (!chrome.contextMenus) return;
    chrome.contextMenus.removeAll(() => {
      const base = { contexts: ['page', 'selection', 'link', 'image', 'video'], documentUrlPatterns: SF.X_ORIGINS };
      chrome.contextMenus.create(Object.assign({ id: 'sf-slop', title: 'Sloplicker: mark this post as slop' }, base));
      chrome.contextMenus.create(Object.assign({ id: 'sf-ok', title: 'Sloplicker: this post is not slop' }, base));
      chrome.contextMenus.create(Object.assign({ id: 'sf-whitelist', title: 'Sloplicker: always trust this account' }, base));
    });
  }

  if (chrome.contextMenus && chrome.contextMenus.onClicked) {
    chrome.contextMenus.onClicked.addListener((info, tab) => {
      if (!tab || !tab.id) return;
      const action = { 'sf-slop': 'slop', 'sf-ok': 'ok', 'sf-whitelist': 'whitelist' }[info.menuItemId];
      if (action) chrome.tabs.sendMessage(tab.id, { type: 'ctx', action }).catch(() => {});
    });
  }

  if (chrome.runtime.onInstalled) {
    chrome.runtime.onInstalled.addListener(async () => {
      createMenus();
      const st = await chrome.storage.local.get(K.settings);
      if (!st[K.settings]) { const out = {}; out[K.settings] = Object.assign({}, SF.DEFAULT_SETTINGS); await chrome.storage.local.set(out); }
      // Attach to X tabs that were already open, so no refresh is needed.
      reconnect().catch(() => {});
    });
  }
  if (chrome.runtime.onStartup) chrome.runtime.onStartup.addListener(createMenus);

  SF._background = { handle, flush, getSettings };
})(typeof globalThis !== 'undefined' ? globalThis : self);
