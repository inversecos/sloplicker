/* Sloplicker — engine/scorer.js
 * Combines phrase patterns, structure, context, custom phrases and the
 * personal model into a 0–100 heuristic suspicion score with an explanation.
 *
 * Post text is only ever *read* (regex matching, counting). Nothing in a post
 * can change how the engine behaves.
 */
(function (root) {
  'use strict';
  const SF = (root.SF = root.SF || {});

  const K = 42;                    // squash constant: score = 100·(1 − e^(−raw/K))
  const HOOK_BONUS = 1.5;
  const FAMILY_BONUS = 6;
  const MAIN_CATS = ['excitement', 'exclusivity', 'formulaic', 'farming'];

  function hookEnd(norm) {
    const m = norm.search(/[.!?\n]/);
    const end = m < 0 ? norm.length : m + 1;
    return Math.max(40, Math.min(end, 140));
  }

  function tailStart(norm) {
    const lastBreak = norm.lastIndexOf('\n');
    return Math.max(0, Math.min(lastBreak < 0 ? norm.length : lastBreak, Math.floor(norm.length * 0.65)));
  }

  /** Compile the user's custom phrases. Plain text is matched loosely; /regex/ is honoured. */
  function compileCustom(list) {
    const out = [];
    (list || []).forEach((item, index) => {
      const src = typeof item === 'string' ? item : item && item.pattern;
      const weight = SF.clamp(Number(item && item.weight) || 20, 1, 60);
      if (!src || !String(src).trim()) return;
      const s = String(src).trim();
      let re = null;
      const m = s.match(/^\/(.+)\/([a-z]*)$/i);
      try {
        if (m) {
          re = new RegExp(m[1], 'gi' + (m[2].indexOf('u') >= 0 ? 'u' : ''));
        } else {
          const body = SF.normalize(s).split(/\s+/).map((w) => SF.escapeRegExp(w).replace(/'/g, "'?")).join('\\s+');
          re = new RegExp('(?:^|[^a-z0-9])' + body + '(?![a-z0-9])', 'gi');
        }
      } catch (e) { re = null; }
      if (re) out.push({ id: 'custom:' + index, cat: 'custom', w: weight, label: 'Your phrase: "' + s.slice(0, 40) + '"', re, hook: false });
    });
    return out;
  }

  function runPattern(p, norm, raw, hEnd, tStart) {
    const src = p.raw ? raw : norm;
    const max = p.max || 1;
    const re = p.re;
    re.lastIndex = 0;
    let m, count = 0, first = -1, snippet = '', guard = 0;
    while ((m = re.exec(src)) && guard++ < 50) {
      if (m[0] === '') { re.lastIndex++; continue; }
      if (p.zone === 'tail' && m.index + m[0].length < tStart) continue;
      if (p.zone === 'hook' && m.index >= hEnd) break;
      if (first < 0) { first = m.index; snippet = m[0].replace(/\s+/g, ' ').trim().slice(0, 60); }
      if (++count >= max) break;
    }
    re.lastIndex = 0;
    if (!count) return null;
    let points = p.linear ? p.w * count : p.w * (1 + 0.5 * (count - 1));
    let inHook = false;
    // A phrase inside quotation marks is usually being mentioned, not used.
    const q = first > 0 ? src.charAt(first - 1) : '';
    const quoted = count === 1 && (q === '"' || q === "'" || q === '«') && !/[a-z0-9]/i.test(src.charAt(first - 2));
    if (quoted) points *= 0.4;
    if (p.hook !== false && !p.raw && first < hEnd && (p.cat === 'excitement' || p.cat === 'exclusivity' || p.cat === 'farming')) {
      points *= HOOK_BONUS;
      inHook = true;
    }
    return { id: p.id, cat: p.cat, label: p.label, points, count, inHook, detail: snippet, amp: !!p.amp,
      at: first, end: first + snippet.length, src: p.raw ? 1 : 0 };
  }

  /** When two patterns of the same family matched the same words, keep the stronger one. */
  function dropOverlaps(hits) {
    const out = [];
    const sorted = hits.slice().sort((a, b) => b.points - a.points);
    for (const h of sorted) {
      const clash = out.some((o) => o.cat === h.cat && o.src === h.src && o.count === 1 && h.count === 1 && h.at >= o.at && h.end <= o.end);
      if (!clash) out.push(h);
    }
    return out;
  }

  /**
   * @param {object} opts { sensitivity 0–100, customPhrases [], model }
   */
  SF.createClassifier = function (opts) {
    opts = opts || {};
    const sensitivity = SF.clamp(opts.sensitivity == null ? 50 : Number(opts.sensitivity), 0, 100);
    const sensMult = 0.5 + sensitivity / 100;       // 0.5× … 1.5×
    const custom = compileCustom(opts.customPhrases);
    const model = opts.model || null;

    /**
     * @param {object} post { text, author?, isReply? }
     * @returns {{score, band, raw, hits, modifiers, features, empty}}
     */
    function classify(post) {
      const rawText = String((post && post.text) || '').slice(0, SF.MAX_TEXT);
      const norm = SF.normalize(rawText);
      if (norm.length < 2) {
        return { score: 0, band: 0, raw: 0, hits: [], modifiers: [], features: [], empty: true };
      }
      const hEnd = hookEnd(norm);
      const tStart = tailStart(norm);
      let hits = [];
      const modifiers = [];

      for (const p of SF.PATTERNS) {
        const h = runPattern(p, norm, rawText, hEnd, tStart);
        if (h) hits.push(h);
      }
      hits = dropOverlaps(hits);
      for (const p of custom) {
        const h = runPattern(p, norm, rawText, hEnd, tStart);
        if (h) hits.push(h);
      }
      const phraseHits = hits.filter((h) => !h.amp);

      const st = SF.analyzeStructure(rawText, norm);
      for (const h of st.hits) {
        const d = SF.EXTRA_LABELS[h.id];
        hits.push(Object.assign({ label: d ? d.label : h.id, count: 1, inHook: false }, h));
      }

      // Weak signals only carry full weight alongside a real phrase hit.
      if (!phraseHits.length) {
        for (const h of hits) if (h.amp) h.points *= 0.6;
      }

      let raw = 0;
      for (const h of hits) raw += h.points;

      const cats = new Set(phraseHits.map((h) => h.cat).filter((c) => MAIN_CATS.indexOf(c) >= 0));
      if (cats.size >= 2) {
        const bonus = FAMILY_BONUS * (cats.size - 1);
        raw += bonus;
        modifiers.push({ label: 'Patterns from ' + cats.size + ' different families', effect: '+' + bonus });
      }
      if (hits.some((h) => h.inHook)) {
        modifiers.push({ label: 'Manufactured hook in the opening line', effect: '×' + HOOK_BONUS + ' on those patterns' });
      }

      const ctx = st.context;
      // A short burst of excitement with nothing else is usually a real person reacting.
      const onlyExcitement = phraseHits.length > 0 && phraseHits.every((h) => h.cat === 'excitement');
      if (onlyExcitement && phraseHits.length <= 2 && ctx.words <= 16) {
        raw *= 0.35;
        modifiers.push({ label: 'Short reaction with no other patterns', effect: '−65%' });
      } else if (phraseHits.length === 1 && phraseHits[0].count === 1 && phraseHits[0].cat !== 'custom' && ctx.words <= 45) {
        // One stock phrase in an otherwise ordinary short post is weak evidence.
        raw *= 0.65;
        modifiers.push({ label: 'Only one pattern in a short post', effect: '−35%' });
      }
      if (ctx.casual > 0 && raw > 0) {
        const mult = 1 - 0.15 * ctx.casual;
        raw *= mult;
        modifiers.push({ label: 'Casual, conversational register', effect: '−' + Math.round((1 - mult) * 100) + '%' });
      }
      if (ctx.tech > 0 && raw > 0) {
        const cut = Math.min(raw, 4 * ctx.tech);
        raw -= cut;
        modifiers.push({ label: 'Specific technical content', effect: '−' + Math.round(cut) });
      }

      if (sensMult !== 1 && raw > 0) {
        raw *= sensMult;
        modifiers.push({ label: 'Your sensitivity setting', effect: '×' + sensMult.toFixed(2) });
      }

      const features = SF.personal.features(hits.map((h) => h.id), norm, post && post.author);
      if (model && model.n) {
        const d = SF.personal.delta(model, features);
        if (Math.abs(d) >= 0.5) {
          raw += d;
          modifiers.push({ label: 'Learned from your feedback', effect: (d > 0 ? '+' : '−') + Math.abs(d).toFixed(0) });
        }
      }

      raw = Math.max(0, raw);
      const score = SF.clamp(Math.round(100 * (1 - Math.exp(-raw / K))), 0, 100);
      hits.sort((a, b) => b.points - a.points);
      for (const h of hits) h.points = Math.round(h.points * 10) / 10;
      return { score, band: SF.bandOf(score), raw: Math.round(raw * 10) / 10, hits, modifiers, features, empty: false };
    }

    return { classify, sensitivity, customCount: custom.length };
  };

  /** Apply an explicit per-post verdict from the user on top of a result. */
  SF.applyOverride = function (result, verdict) {
    if (!verdict) return result;
    const r = Object.assign({}, result, { hits: result.hits.slice() });
    if (verdict === 'slop') {
      r.score = Math.max(r.score, 90);
      r.hits.unshift({ id: 'user.slop', cat: 'feedback', label: SF.EXTRA_LABELS['user.slop'].label, points: 0, count: 1 });
    } else if (verdict === 'ok') {
      r.score = Math.min(r.score, 10);
      r.hits.unshift({ id: 'user.ok', cat: 'feedback', label: SF.EXTRA_LABELS['user.ok'].label, points: 0, count: 1 });
    }
    r.band = SF.bandOf(r.score);
    r.override = verdict;
    return r;
  };

  /** Blend an optional on-device AI estimate into a heuristic result. */
  SF.blendAI = function (result, aiScore) {
    const ai = SF.clamp(Math.round(Number(aiScore)), 0, 100);
    if (!isFinite(ai)) return result;
    const r = Object.assign({}, result, { hits: result.hits.slice() });
    r.score = SF.clamp(Math.round(result.score * 0.6 + ai * 0.4), 0, 100);
    r.band = SF.bandOf(r.score);
    r.ai = ai;
    r.hits.push({ id: 'ai.local', cat: 'ai', label: SF.EXTRA_LABELS['ai.local'].label + ': ' + ai, points: 0, count: 1 });
    return r;
  };

  SF.ENGINE_VERSION = '1.0.0';
})(typeof globalThis !== 'undefined' ? globalThis : self);
