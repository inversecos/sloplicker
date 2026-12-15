/* Sloplicker — popup/popup.js */
(function () {
  'use strict';
  const SF = globalThis.SF;
  const K = SF.KEYS;
  const $ = (id) => document.getElementById(id);
  let settings = SF.withDefaults(null);

  const fmt = (n) => (n >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1) + 'k' : String(n));

  function save(patch) {
    settings = SF.withDefaults(Object.assign({}, settings, patch));
    const out = {}; out[K.settings] = settings;
    return chrome.storage.local.set(out);     // content scripts react instantly via storage.onChanged
  }

  function sensLabel(v) {
    return v <= 25 ? 'Lenient' : v < 45 ? 'Relaxed' : v <= 55 ? 'Balanced' : v <= 75 ? 'Strict' : 'Very strict';
  }

  function render() {
    $('enabled').checked = settings.enabled;
    document.body.classList.toggle('off', !settings.enabled);
    const seg = $('mode');
    seg.textContent = '';
    for (const m of SF.MODES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = m.label;
      b.setAttribute('aria-pressed', String(settings.mode === m.key));
      b.addEventListener('click', () => save({ mode: m.key }).then(render));
      seg.appendChild(b);
    }
    $('modeHint').textContent = SF.MODES.find((m) => m.key === settings.mode).hint;
    $('thresholdRow').hidden = settings.mode !== 'hide';
    $('hideThreshold').value = settings.hideThreshold;
    $('sensitivity').value = settings.sensitivity;
    $('sensLabel').textContent = sensLabel(settings.sensitivity) + ' · ' + settings.sensitivity;
  }

  async function loadStats() {
    try {
      const s = await chrome.runtime.sendMessage({ type: 'getStats' });
      if (!s || s.error) throw new Error((s && s.error) || 'no response');
      $('scanned').textContent = fmt(s.all.scanned);
      $('pct').textContent = s.all.scanned ? s.all.pct.toFixed(s.all.pct < 10 ? 1 : 0) + '%' : '–';
      $('today').textContent = fmt(s.today.scanned);
    } catch (e) {
      $('scanned').textContent = $('pct').textContent = $('today').textContent = '–';
    }
  }

  async function loadStatus() {
    const dot = $('statusDot'), text = $('statusText');
    const set = (cls, msg) => { dot.className = 'status-dot ' + cls; text.textContent = msg; };
    if (!settings.enabled) return set('', 'Paused. Posts are not being scanned.');
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs[0];
      if (!tab || !tab.id) return set('', 'Open x.com to start filtering.');
      let d = null;
      try { d = await chrome.tabs.sendMessage(tab.id, { type: 'diag' }); } catch (e) { d = null; }
      if (d && d.active) return set('ok', 'Active on this tab · ' + d.discovered + ' posts seen this session');
      if (tab.url && /^https:\/\/(x|twitter)\.com\//.test(tab.url)) return set('warn', 'Not connected to this tab. Open Diagnostics and press Reconnect.');
      return set('', 'Open x.com to start filtering.');
    } catch (e) {
      set('', 'Open x.com to start filtering.');
    }
  }

  $('enabled').addEventListener('change', (e) => save({ enabled: e.target.checked }).then(() => { render(); loadStatus(); }));
  $('sensitivity').addEventListener('input', (e) => { $('sensLabel').textContent = sensLabel(+e.target.value) + ' · ' + e.target.value; });
  $('sensitivity').addEventListener('change', (e) => save({ sensitivity: +e.target.value }).then(render));
  $('hideThreshold').addEventListener('change', (e) => save({ hideThreshold: +e.target.value }).then(render));

  chrome.storage.local.get(K.settings).then((s) => {
    settings = SF.withDefaults(s[K.settings]);
    render();
    loadStatus();
    loadStats();
    setInterval(loadStats, 2000);
  });
})();
