/* Sloplicker — engine/personal.js
 * Personalised scoring: a tiny online logistic-regression model trained only
 * on the user's own "slop" / "not slop" feedback. It never leaves the device.
 *
 * Features are sparse keys:
 *   i:<indicator id>  which detection patterns fired
 *   t:<word>          content words in the post
 *   a:<handle>        the author
 * The model's output is converted to a bounded raw-point adjustment that the
 * scorer adds before squashing, so feedback nudges scores rather than
 * replacing the heuristics.
 */
(function (root) {
  'use strict';
  const SF = (root.SF = root.SF || {});

  const LR = 1.5;
  const SCALE = 16;       // logit → raw points
  const MAX_DELTA = 40;
  const MAX_FEATURES = 4000;
  const STOP = new Set(('this that with have from they will your what when were been their there would about which could should ' +
    'just like into than then them these those some more most very much many also only over such here because while where after ' +
    'before being does doing dont cant wont youre thats its it\'s i\'m you\'re that\'s don\'t can\'t won\'t have\'nt really still ' +
    'every other people thing things going make made know want need time good even back well work').split(' '));

  function valueOf(key) {
    return key.charCodeAt(0) === 105 /* i */ ? 1.5 : key.charCodeAt(0) === 97 /* a */ ? 2 : 1;
  }

  function vector(keys) {
    let norm = 0;
    const vals = keys.map((k) => { const v = valueOf(k); norm += v * v; return v; });
    norm = Math.sqrt(norm) || 1;
    return vals.map((v) => v / norm);
  }

  const personal = {
    empty() {
      return { w: {}, b: 0, n: 0, pos: 0, neg: 0, v: 1 };
    },

    /** Build feature keys from a classification's hits, the text and author. */
    features(hitIds, norm, author) {
      const keys = [];
      for (const id of hitIds) if (id.indexOf('user.') !== 0 && id !== 'ai.local') keys.push('i:' + id);
      const seen = new Set();
      const toks = norm.match(/[a-z][a-z']{3,}/g) || [];
      for (const t of toks) {
        if (seen.size >= 40) break;
        if (STOP.has(t) || seen.has(t)) continue;
        seen.add(t);
        keys.push('t:' + t);
      }
      if (author) keys.push('a:' + String(author).toLowerCase());
      return keys;
    },

    logit(model, keys) {
      if (!model || !model.n || !keys.length) return 0;
      const x = vector(keys);
      let z = model.b || 0;
      for (let i = 0; i < keys.length; i++) {
        const w = model.w[keys[i]];
        if (w) z += w * x[i];
      }
      return z;
    },

    /** Raw-point adjustment (−40…+40) for a post with these features. */
    delta(model, keys) {
      return SF.clamp(personal.logit(model, keys) * SCALE, -MAX_DELTA, MAX_DELTA);
    },

    /** One SGD step. label: 1 = slop, 0 = not slop. Returns the same model. */
    update(model, keys, label) {
      if (!keys || !keys.length) return model;
      const x = vector(keys);
      let z = model.b || 0;
      for (let i = 0; i < keys.length; i++) z += (model.w[keys[i]] || 0) * x[i];
      const p = 1 / (1 + Math.exp(-z));
      const g = (label ? 1 : 0) - p;
      for (let i = 0; i < keys.length; i++) {
        model.w[keys[i]] = (model.w[keys[i]] || 0) + LR * g * x[i];
      }
      model.b = SF.clamp((model.b || 0) + LR * g * 0.05, -0.5, 0.5);
      model.n = (model.n || 0) + 1;
      if (label) model.pos = (model.pos || 0) + 1; else model.neg = (model.neg || 0) + 1;
      const all = Object.keys(model.w);
      if (all.length > MAX_FEATURES) {
        all.sort((a, b) => Math.abs(model.w[a]) - Math.abs(model.w[b]));
        for (let i = 0; i < all.length - MAX_FEATURES * 0.75; i++) delete model.w[all[i]];
      }
      return model;
    },

    /** The indicators the user's feedback has pushed furthest, for the settings page. */
    summary(model, limit) {
      const out = [];
      for (const k of Object.keys((model && model.w) || {})) {
        if (k.charCodeAt(0) !== 105) continue;
        out.push({ id: k.slice(2), weight: model.w[k] });
      }
      out.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
      return out.slice(0, limit || 8);
    }
  };

  SF.personal = personal;
})(typeof globalThis !== 'undefined' ? globalThis : self);
