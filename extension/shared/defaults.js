/* Sloplicker — shared/defaults.js
 * Default settings, storage keys and small storage helpers shared by every context.
 */
(function (root) {
  'use strict';
  const SF = (root.SF = root.SF || {});

  SF.KEYS = {
    settings: 'settings',     // user preferences
    model: 'model',           // personal feedback model
    overrides: 'overrides',   // { postId: 'slop' | 'ok' }
    analytics: 'analytics',   // { days: { 'YYYY-MM-DD': dayRecord } }
    seen: 'seen'              // [[postId, flags], …] for de-duplication
  };

  SF.DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    mode: 'heuristic',        // 'monitor' | 'heuristic' | 'hide'
    sensitivity: 50,          // 0–100
    hideThreshold: 60,        // hide mode: collapse posts scoring at least this
    hideCompletely: false,    // hide mode: remove posts without a placeholder
    badgePosition: 'auto',    // 'auto' (beside the post when there is room) | 'inside'
    aiAssist: false,          // optional on-device model (Chrome built-in AI)
    customPhrases: [],        // [{ pattern, weight }]
    whitelist: []             // lower-case handles without '@'
  });

  // Accounts that are never scored, whatever the settings say (lower-case, no '@').
  SF.ALWAYS_TRUSTED = Object.freeze(['inversecos', 'xintraorg']);

  SF.MODES = [
    { key: 'monitor', label: 'Monitor', hint: 'Change nothing. Just collect analytics.' },
    { key: 'heuristic', label: 'Heuristic', hint: '' },
    { key: 'hide', label: 'Hide', hint: 'Collapse posts above your threshold.' }
  ];

  SF.X_ORIGINS = ['https://x.com/*', 'https://twitter.com/*'];
  SF.CONTENT_FILES = [
    'engine/core.js', 'engine/patterns.js', 'engine/structure.js', 'engine/personal.js', 'engine/scorer.js',
    'shared/defaults.js', 'content/content.js'
  ];

  SF.withDefaults = function (stored) {
    const s = Object.assign({}, SF.DEFAULT_SETTINGS, stored || {});
    s.customPhrases = Array.isArray(s.customPhrases) ? s.customPhrases : [];
    s.whitelist = Array.isArray(s.whitelist) ? s.whitelist : [];
    if (['monitor', 'heuristic', 'hide'].indexOf(s.mode) < 0) s.mode = 'heuristic';
    s.sensitivity = SF.clamp(Number(s.sensitivity) || 0, 0, 100);
    s.hideThreshold = SF.clamp(Number(s.hideThreshold) || 60, SF.FLAG_MIN, 100);
    return s;
  };

  SF.cleanHandle = function (h) {
    return String(h || '').trim().replace(/^@/, '').replace(/^https?:\/\/(?:x|twitter)\.com\//i, '').split(/[/?#\s]/)[0].toLowerCase();
  };

  /** Test hook: lets the test runner hand each script its own fake `chrome`. */
  SF.chromeFor = function (role) {
    return (root.__sfChrome && root.__sfChrome(role)) || root.chrome;
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
