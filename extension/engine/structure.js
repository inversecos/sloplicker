/* Sloplicker — engine/structure.js
 * Structural (non-phrase) signals and context signals.
 * These look at shape — line breaks, question density, emoji bullets — and at
 * evidence that a post is casual or technical, which lowers suspicion.
 */
(function (root) {
  'use strict';
  const SF = (root.SF = root.SF || {});

  const HYPE_EMOJI = /[\u{1F6A8}\u{1F525}\u{1F680}\u{1F92F}\u{1F440}\u{1F447}\u{1F9F5}⚡\u{1F4B0}\u{1F4C8}‼\u{1F4A5}\u{1F3AF}\u{1F9E0}\u{1F4A1}]/gu;
  const BULLET = /^\s*(?:[→➡•▪▸►✅✔❌\u{1F449}\u{1F539}\u{1F538}⭐\u{1F4CC}\u{1F525}⚡]|\d{1,2}[.)\/]\s|[-*]\s)/u;
  const SLANG = /\b(?:lol|lmao|lmfao|tbh|ngl|idk|imo|imho|bruh|omg|wtf|smh|fr|rn|gonna|wanna|kinda|sorta|ain'?t|y'?all|ha(?:ha)+|hehe|oof|yikes|welp|dunno|gotta|tho|pls|plz|thx|ugh|bro)\b/g;
  const TECH = /`[^`]+`|```|\b[a-z_]+\([^)]*\)|=>|\s--[a-z][\w-]+|\b(?:v|version )\d+\.\d+(?:\.\d+)?\b|\b\d+(?:\.\d+)? ?(?:ms|kb|mb|gb|tb|fps|hz|rps|qps|tokens?\/s|req\/s)\b|\b(?:stack ?trace|segfault|null pointer|regex|mutex|kernel|compiler|commit|pull request|\bpr #?\d+|merge conflict|repro(?:duce)?|benchmark(?:s|ed)?|latency|p99|p95|throughput|refactor(?:ed|ing)?|typescript|postgres|sqlite|kubernetes|docker|rustc|gcc|llvm|cuda|numpy|pytorch|stderr|stdout|localhost|api key|changelog|release notes|unit tests?|ci(?:\/cd)?)\b|\b(?:github\.com|arxiv\.org|gitlab\.com|stackoverflow\.com|docs\.[a-z]+\.[a-z]+)\b|[a-z_]+\.(?:js|ts|py|rs|go|cpp|json|yaml|toml|md)\b|\b0x[0-9a-f]+\b|\b[a-z]+_[a-z_]+\b/g;

  function countMatches(re, text) {
    re.lastIndex = 0;
    let n = 0;
    while (re.exec(text)) n++;
    re.lastIndex = 0;
    return n;
  }

  /**
   * @param {string} raw   original text
   * @param {string} norm  normalised text
   * @returns {{hits: Array, context: object}}
   */
  SF.analyzeStructure = function (raw, norm) {
    const hits = [];
    const lines = raw.split(/\n/);
    const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
    const blank = lines.length - nonEmpty.length;
    const words = norm.split(/\s+/).filter(Boolean);
    const sentences = norm.split(/[.!?\n]+/).map((s) => s.trim()).filter(Boolean);

    // One-sentence-per-line "broetry"
    if (nonEmpty.length >= 4) {
      const short = nonEmpty.filter((l) => l.length <= 90 && (l.match(/[.!?](?:\s|$)/g) || []).length <= 1).length;
      const ratio = short / nonEmpty.length;
      const avg = nonEmpty.reduce((a, l) => a + l.length, 0) / nonEmpty.length;
      if (ratio >= 0.75 && blank >= Math.floor(nonEmpty.length / 2)) {
        const strong = nonEmpty.length >= 5 && avg < 75;
        hits.push({ id: 'st.linebreaks', cat: 'formulaic', points: strong ? 16 : (avg < 45 ? 12 : 8), amp: !strong,
          detail: nonEmpty.length + ' short lines, ' + blank + ' blank lines' });
      }
    }

    // Short hook line, blank line, then the rest
    if (lines.length >= 3 && lines[0].trim().length > 0 && lines[0].trim().length <= 70 && lines[1].trim() === '' && nonEmpty.length >= 3) {
      hits.push({ id: 'st.hookbreak', cat: 'formulaic', points: 4, amp: true, detail: 'opening line stands alone' });
    }

    // Rhetorical question density
    const q = (norm.match(/\?(?:\s|$)/g) || []).length;
    if (q >= 2 && words.length <= 140) {
      hits.push({ id: 'st.questions', cat: 'formulaic', points: q >= 3 ? 10 : 6, amp: true, detail: q + ' questions' });
    }

    // Emoji / arrow bullet lists
    const bullets = nonEmpty.filter((l) => BULLET.test(l)).length;
    if (bullets >= 3) {
      hits.push({ id: 'st.bullets', cat: 'formulaic', points: 5, amp: true, detail: bullets + ' bullet lines' });
    }

    // Hype emoji
    const emoji = countMatches(HYPE_EMOJI, raw);
    if (emoji >= 1) {
      hits.push({ id: 'st.emoji', cat: 'excitement', points: emoji >= 3 ? 8 : 4, amp: true, detail: emoji + ' hype emoji' });
    }

    // Shouting
    const rawWords = raw.split(/\s+/).filter((w) => /[A-Za-z]{3,}/.test(w));
    const caps = rawWords.filter((w) => /^[^a-z]*[A-Z]{3,}[^a-z]*$/.test(w) && !/^[@#$]/.test(w)).length;
    const bangs = (raw.match(/!{2,}/g) || []).length;
    if ((caps >= 3 && caps / Math.max(1, rawWords.length) >= 0.15) || bangs >= 2) {
      hits.push({ id: 'st.shouting', cat: 'excitement', points: 5, amp: true, detail: caps + ' all-caps words' });
    }

    // Em-dash density
    const dashes = (raw.match(/—/g) || []).length;
    if (dashes >= 2) {
      hits.push({ id: 'st.dashes', cat: 'formulaic', points: dashes >= 4 ? 7 : 4, amp: true, detail: dashes + ' em dashes' });
    }

    // ── context: casual human register ──
    let casual = 0;
    const slang = countMatches(SLANG, norm);
    casual += Math.min(2, slang);
    const rawSentences = raw.split(/[.!?\n]+/).map((s) => s.trim()).filter((s) => /[A-Za-z]/.test(s));
    if (rawSentences.length) {
      const lower = rawSentences.filter((s) => /^[^A-Za-z]*[a-z]/.test(s)).length;
      if (lower / rawSentences.length >= 0.6) casual += 1;
    }

    // ── context: technical substance ──
    const tech = Math.min(3, countMatches(TECH, norm));

    return {
      hits,
      context: { words: words.length, sentences: sentences.length, lines: nonEmpty.length, casual: Math.min(3, casual), tech, questions: q }
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
