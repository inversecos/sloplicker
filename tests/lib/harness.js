/* Minimal browser test harness (no dependencies).
 * Tests register with test(name, fn); run() executes them in order and writes
 * a machine-readable summary into <pre id="sf-test-output"> for the headless runner.
 */
(function () {
  'use strict';
  const tests = [];
  const extra = {};

  globalThis.test = function (name, fn) { tests.push({ name, fn }); };
  globalThis.assert = function (cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); };
  globalThis.assertEqual = function (a, b, msg) {
    if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  };
  globalThis.sleep = function (ms) { return new Promise((r) => setTimeout(r, ms)); };
  globalThis.attach = function (key, value) { extra[key] = value; };

  globalThis.runTests = async function () {
    const results = [];
    for (const t of tests) {
      const started = performance.now();
      try {
        await t.fn();
        results.push({ name: t.name, ok: true, ms: Math.round(performance.now() - started) });
      } catch (e) {
        results.push({ name: t.name, ok: false, error: String((e && e.message) || e) });
      }
    }
    const summary = {
      suite: document.title, total: results.length, passed: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length, results, extra
    };
    const out = document.getElementById('sf-test-output') || document.body.appendChild(document.createElement('pre'));
    out.id = 'sf-test-output';
    out.textContent = 'SFTEST-BEGIN' + JSON.stringify(summary) + 'SFTEST-END';
    // The headless runner reads this line from the browser's log.
    console.log('SFTEST-B64:' + btoa(unescape(encodeURIComponent(JSON.stringify(summary)))) + ':END');
    const view = document.getElementById('sf-test-view');
    if (view) {
      view.textContent = '';
      const head = document.createElement('p');
      head.textContent = summary.passed + ' / ' + summary.total + ' passed';
      head.style.fontWeight = '700';
      head.style.color = summary.failed ? '#c4161c' : '#00703c';
      view.appendChild(head);
      for (const r of results) {
        const li = document.createElement('div');
        li.textContent = (r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.error);
        li.style.color = r.ok ? '' : '#c4161c';
        view.appendChild(li);
      }
    }
    return summary;
  };
})();
