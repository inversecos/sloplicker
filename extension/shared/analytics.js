/* Sloplicker — shared/analytics.js
 * Pure analytics logic (no browser APIs) so it can be unit-tested:
 * de-duplicated recording into per-day buckets, roll-ups and anonymised export.
 *
 * Nothing stored here identifies a post's content or author. Day buckets hold
 * only counts. Post IDs live in a separate de-duplication list that is never
 * exported.
 */
(function (root) {
  'use strict';
  const SF = (root.SF = root.SF || {});

  const SEEN_COUNTED = 1;
  const SEEN_HIDDEN = 2;
  const MAX_SEEN = 15000;
  const MAX_DAYS = 400;
  const TYPES = ['original', 'reply', 'quote', 'repost'];

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  const A = {
    SEEN_COUNTED, SEEN_HIDDEN, MAX_SEEN, TYPES,

    dayKey(ts) {
      const d = new Date(ts);
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    },

    emptyDay() {
      return { scanned: 0, flagged: 0, hidden: 0, bands: [0, 0, 0, 0], hist: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        types: { original: 0, reply: 0, quote: 0, repost: 0 }, patterns: {}, fp: 0, slop: 0 };
    },

    /** state = { days: {}, seen: Map<id, flags> } */
    emptyState() {
      return { days: {}, seen: new Map() };
    },

    day(state, ts) {
      const k = A.dayKey(ts);
      return state.days[k] || (state.days[k] = A.emptyDay());
    },

    /**
     * Record a batch of classified posts. Each unique post ID is counted once,
     * ever; a later report can only add the "hidden" flag.
     * @returns {{added:number, hidden:number}}
     */
    record(state, posts, now) {
      let added = 0, hidden = 0;
      const d = A.day(state, now);
      for (const p of posts || []) {
        if (!p || !p.id) continue;
        const id = String(p.id);
        const flags = state.seen.get(id) || 0;
        let next = flags;
        if (!(flags & SEEN_COUNTED)) {
          const score = SF.clamp(Math.round(Number(p.score) || 0), 0, 100);
          d.scanned++;
          d.bands[SF.bandOf(score)]++;
          d.hist[Math.min(9, Math.floor(score / 10))]++;
          const type = TYPES.indexOf(p.type) >= 0 ? p.type : 'original';
          d.types[type]++;
          if (score >= SF.FLAG_MIN) {
            d.flagged++;
            for (const h of p.hits || []) {
              const key = String(h).slice(0, 40);
              d.patterns[key] = (d.patterns[key] || 0) + 1;
            }
          }
          next |= SEEN_COUNTED;
          added++;
        }
        if (p.hidden && !(flags & SEEN_HIDDEN)) {
          d.hidden++;
          next |= SEEN_HIDDEN;
          hidden++;
        }
        if (next !== flags) {
          state.seen.delete(id);       // re-insert so Map order tracks recency
          state.seen.set(id, next);
        }
      }
      A.prune(state);
      return { added, hidden };
    },

    recordFeedback(state, verdict, now) {
      const d = A.day(state, now);
      if (verdict === 'ok') d.fp++;
      else if (verdict === 'slop') d.slop++;
    },

    prune(state) {
      if (state.seen.size > MAX_SEEN) {
        let drop = state.seen.size - Math.floor(MAX_SEEN * 0.9);
        for (const k of state.seen.keys()) { if (drop-- <= 0) break; state.seen.delete(k); }
      }
      const keys = Object.keys(state.days);
      if (keys.length > MAX_DAYS) {
        keys.sort();
        for (let i = 0; i < keys.length - MAX_DAYS; i++) delete state.days[keys[i]];
      }
    },

    add(into, d) {
      into.scanned += d.scanned || 0;
      into.flagged += d.flagged || 0;
      into.hidden += d.hidden || 0;
      into.fp += d.fp || 0;
      into.slop += d.slop || 0;
      for (let i = 0; i < 4; i++) into.bands[i] += (d.bands && d.bands[i]) || 0;
      for (let i = 0; i < 10; i++) into.hist[i] += (d.hist && d.hist[i]) || 0;
      for (const t of TYPES) into.types[t] += (d.types && d.types[t]) || 0;
      for (const k of Object.keys(d.patterns || {})) into.patterns[k] = (into.patterns[k] || 0) + d.patterns[k];
      return into;
    },

    /** Sum every day in [fromKey, toKey] (inclusive, either may be null). */
    totals(days, fromKey, toKey) {
      const t = A.emptyDay();
      for (const k of Object.keys(days || {})) {
        if (fromKey && k < fromKey) continue;
        if (toKey && k > toKey) continue;
        A.add(t, days[k]);
      }
      t.pct = t.scanned ? (t.flagged / t.scanned) * 100 : 0;
      return t;
    },

    /** Monday-based start of the week containing the given day key. */
    weekStart(key) {
      const [y, m, d] = key.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const dow = (dt.getDay() + 6) % 7;
      dt.setDate(dt.getDate() - dow);
      return A.dayKey(dt.getTime());
    },

    /**
     * Continuous time series ending today.
     * @param {'day'|'week'|'month'} gran
     * @param {number} count number of periods
     */
    series(days, gran, count, now) {
      const out = [];
      const index = {};
      const end = new Date(now);
      end.setHours(12, 0, 0, 0);
      for (let i = count - 1; i >= 0; i--) {
        const dt = new Date(end);
        let key, label;
        if (gran === 'month') {
          dt.setDate(1); dt.setMonth(dt.getMonth() - i);
          key = dt.getFullYear() + '-' + pad(dt.getMonth() + 1);
          label = dt.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
        } else if (gran === 'week') {
          dt.setDate(dt.getDate() - i * 7);
          key = A.weekStart(A.dayKey(dt.getTime()));
          const [y, m, d] = key.split('-').map(Number);
          label = new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        } else {
          dt.setDate(dt.getDate() - i);
          key = A.dayKey(dt.getTime());
          label = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        }
        const rec = Object.assign(A.emptyDay(), { key, label });
        index[key] = rec;
        out.push(rec);
      }
      for (const k of Object.keys(days || {})) {
        const bucket = gran === 'month' ? k.slice(0, 7) : gran === 'week' ? A.weekStart(k) : k;
        if (index[bucket]) A.add(index[bucket], days[k]);
      }
      for (const r of out) r.pct = r.scanned ? (r.flagged / r.scanned) * 100 : 0;
      return out;
    },

    topPatterns(patterns, filter, limit) {
      const rows = [];
      for (const id of Object.keys(patterns || {})) {
        const d = SF.describeIndicator(id);
        if (filter && !filter(d, id)) continue;
        rows.push({ id, label: d.label, cat: d.cat, count: patterns[id] });
      }
      rows.sort((a, b) => b.count - a.count);
      return rows.slice(0, limit || 8);
    },

    /** Anonymised export: daily counts only. No post IDs, handles or text. */
    exportRows(days) {
      return Object.keys(days || {}).sort().map((k) => {
        const d = Object.assign(A.emptyDay(), days[k]);
        return {
          date: k, posts_scanned: d.scanned, posts_flagged: d.flagged,
          pct_flagged: d.scanned ? Math.round((d.flagged / d.scanned) * 1000) / 10 : 0,
          posts_hidden: d.hidden, false_positives_reported: d.fp, marked_as_slop: d.slop,
          band_low: d.bands[0], band_some: d.bands[1], band_strong: d.bands[2], band_very_strong: d.bands[3],
          score_histogram: d.hist.slice(), types: Object.assign({}, d.types), patterns: Object.assign({}, d.patterns)
        };
      });
    },

    toJSON(days, now) {
      return JSON.stringify({
        format: 'sloplicker-analytics', version: 1, exported_at: new Date(now).toISOString(),
        note: 'Anonymised daily aggregates. Contains no post IDs, account names or post text. Scores are heuristic suspicion, not a probability of AI authorship.',
        flag_threshold: SF.FLAG_MIN, days: A.exportRows(days)
      }, null, 2);
    },

    toCSV(days) {
      const rows = A.exportRows(days);
      const ids = new Set();
      for (const r of rows) for (const k of Object.keys(r.patterns)) ids.add(k);
      const pat = Array.from(ids).sort();
      const head = ['date', 'posts_scanned', 'posts_flagged', 'pct_flagged', 'posts_hidden', 'false_positives_reported', 'marked_as_slop',
        'band_low', 'band_some', 'band_strong', 'band_very_strong']
        .concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => 'score_' + i * 10 + '_' + (i === 9 ? 100 : i * 10 + 9)))
        .concat(TYPES.map((t) => 'type_' + t))
        .concat(pat.map((p) => 'pattern_' + p.replace(/[^a-z0-9]+/gi, '_')));
      const lines = [head.join(',')];
      for (const r of rows) {
        lines.push([r.date, r.posts_scanned, r.posts_flagged, r.pct_flagged, r.posts_hidden, r.false_positives_reported, r.marked_as_slop,
          r.band_low, r.band_some, r.band_strong, r.band_very_strong]
          .concat(r.score_histogram).concat(TYPES.map((t) => r.types[t] || 0)).concat(pat.map((p) => r.patterns[p] || 0)).join(','));
      }
      return lines.join('\r\n') + '\r\n';
    }
  };

  SF.analytics = A;
})(typeof globalThis !== 'undefined' ? globalThis : self);
