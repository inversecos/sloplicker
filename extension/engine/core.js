/* Sloplicker — engine/core.js
 * Shared namespace, text normalisation and small helpers.
 * Every engine file is a classic script that attaches to globalThis.SF so the
 * same code runs in the content script, the service worker (importScripts),
 * extension pages and the test runner without a build step.
 */
(function (root) {
  'use strict';
  const SF = (root.SF = root.SF || {});

  /** Score bands used everywhere (engine, UI, analytics). */
  SF.BANDS = [
    { min: 0, max: 25, key: 'low', label: 'Low suspicion' },
    { min: 26, max: 50, key: 'some', label: 'Some suspicious patterns' },
    { min: 51, max: 75, key: 'strong', label: 'Strong indicators' },
    { min: 76, max: 100, key: 'very', label: 'Very strong indicators' }
  ];
  /** Posts at or above this score are "flagged" (annotated on the timeline). */
  SF.FLAG_MIN = 26;
  SF.MAX_TEXT = 4000;

  SF.bandOf = function (score) {
    return score >= 76 ? 3 : score >= 51 ? 2 : score >= 26 ? 1 : 0;
  };

  SF.clamp = function (v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  };

  /**
   * Normalise post text for phrase matching: fold Unicode styling (bold/italic
   * "maths" letters), straighten quotes, lower-case, collapse spaces. Line
   * breaks are preserved because several patterns are sentence/line scoped.
   */
  SF.normalize = function (text) {
    if (!text) return '';
    let t = String(text).slice(0, SF.MAX_TEXT);
    try { t = t.normalize('NFKC'); } catch (e) { /* ignore */ }
    return t
      .replace(/[​-‍⁠﻿]/g, '')
      .replace(/[‘’‛′`´]/g, "'")
      .replace(/[“”„″]/g, '"')
      .replace(/…/g, '...')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t ]+/g, ' ')
      .replace(/ ?\n ?/g, '\n')
      .toLowerCase()
      .trim();
  };

  /** Small, stable string hash (djb2) used for posts without a permalink. */
  SF.hash = function (str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };

  SF.escapeRegExp = function (s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
