/* Sloplicker — content/content.js
 * Runs on x.com. Finds posts as X renders them (infinite scroll and SPA
 * navigation included), classifies each one locally, and applies the current
 * display mode. All DOM it adds is prefixed "sf-" and is removed cleanly.
 *
 * Post text is treated strictly as data: it is read with textContent, matched
 * with regular expressions and written back only via textContent.
 */
(function (root) {
  'use strict';
  const SF = root.SF;
  const chrome = SF.chromeFor('content');
  if (!chrome || !chrome.runtime) return;

  const K = SF.KEYS;
  const DOC = document;
  const INSTANCE = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  // X currently serves two page structures. Both are supported:
  //   current: <div role="article" data-href="/user/status/ID"><article>…</article></div>
  //   legacy:  <div><article data-testid="tweet">…</article></div>
  // In both, the <article> is what gets faded and its parent hosts our badge.
  const NEW_ROOT = 'div[role="article"][data-href*="/status/"]';
  const SEL = {
    article: 'article[data-testid="tweet"], ' + NEW_ROOT + ' > article',
    text: '[data-testid="tweetText"]',
    userName: '[data-testid="User-Name"]',
    social: '[data-testid="socialContext"]',
    avatar: '[data-testid="Tweet-User-Avatar"], [data-post-avatar]',
    primary: '[data-testid="primaryColumn"], main section, main ' + NEW_ROOT,
    sidebar: '[data-testid="sidebarColumn"], main ~ aside, aside'
  };
  const RESERVED = /^(home|explore|search|notifications|messages|i|settings|compose|login|signup|tos|privacy|jobs|about)$/i;

  // Take over from any older instance (extension reloaded / re-injected).
  DOC.documentElement.dataset.sfInstance = INSTANCE;
  removeAllUI();

  let settings = SF.withDefaults(null);
  let model = null;
  let overrides = {};
  let classifier = SF.createClassifier(settings);
  let renderRev = 1;
  let dead = false;
  let ready = false;

  const cache = new Map();          // "id|textLength" → base result
  const tracked = new WeakMap();    // article → { key, rev }
  const revealed = new Set();       // post IDs the user chose to keep visible
  const reported = new Map();       // post ID → flags already sent to analytics
  const discovered = new Set();
  let pendingReports = [];
  let reportTimer = null;
  let scanTimer = null;
  let openPop = null;
  let lastCtxArticle = null;
  let gutter = { key: '', ok: false };
  let lastBg = '';
  const ai = { queue: [], busy: false, available: null };

  const diag = {
    active: true, instance: INSTANCE, startedAt: Date.now(), timelineFound: false, articlesInDom: 0,
    classified: 0, lastScan: 0, lastScanMs: 0, scans: 0, errors: [], backgroundOk: null
  };

  function logError(where, e) {
    const msg = where + ': ' + String((e && e.message) || e);
    diag.errors.push({ t: Date.now(), msg });
    if (diag.errors.length > 20) diag.errors.shift();
  }

  function alive() {
    if (dead) return false;
    let ok = DOC.documentElement.dataset.sfInstance === INSTANCE;
    try { ok = ok && !!chrome.runtime.id; } catch (e) { ok = false; }
    if (!ok) teardown();
    return ok;
  }

  /* ───────────── page helpers ───────────── */
  function pageType() {
    const p = location.pathname;
    if (/^\/home\/?$/.test(p)) {
      const tab = DOC.querySelector('[role="tablist"] [role="tab"][aria-selected="true"]');
      const name = tab ? tab.textContent.trim().toLowerCase() : '';
      return name.indexOf('following') >= 0 ? 'following' : 'home';
    }
    if (/^\/search/.test(p)) return 'search';
    if (/^\/[^/]+\/status\/\d+/.test(p)) return 'post';
    const first = p.split('/')[1] || '';
    if (first && !RESERVED.test(first)) return 'profile';
    return first || 'other';
  }

  function focalId() {
    const m = location.pathname.match(/^\/[^/]+\/status\/(\d+)/);
    return m ? m[1] : null;
  }

  function textOf(el) {
    let out = '';
    const walk = (n) => {
      if (n.nodeType === 3) out += n.data;
      else if (n.nodeType === 1) {
        if (n.tagName === 'IMG') out += n.getAttribute('alt') || '';
        else for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
      }
    };
    walk(el);
    return out;
  }

  /** Current X layout: everything hangs off the post root's data-href and id suffixes. */
  function extractNew(article, root) {
    const m = (root.getAttribute('data-href') || '').match(/\/([^/]+)\/status\/(\d+)/);
    if (!m) return null;
    const author = m[1], id = m[2];
    const quoteEl = article.querySelector('[data-slot="embedded-tweet-frame"]');
    const own = (sel) => {
      const list = article.querySelectorAll(sel);
      for (let i = 0; i < list.length; i++) if (!quoteEl || !quoteEl.contains(list[i])) return list[i];
      return null;
    };
    const textEl = own('[id$="-text"]');
    const text = textEl ? textOf(textEl).trim() : '';
    const social = own('[id$="-social"]');
    const reply = own('[id$="-reply"]');
    const focal = focalId();
    let type = 'original';
    if (social && /repost|retweet/i.test(social.textContent)) type = 'repost';
    else if (quoteEl) type = 'quote';
    else if (reply || (focal && id !== focal && id.length >= focal.length && id > focal)) type = 'reply';
    return { id, author: author.toLowerCase(), text, type, isFocal: !!focal && id === focal };
  }

  /** Read one post: id, author, own text and whether it is a reply / quote / repost. */
  function extract(article) {
    const root = article.parentElement;
    if (root && root.matches && root.matches(NEW_ROOT)) return extractNew(article, root);
    // A quoted post is an inner role="link" block with its own author line.
    let quoteEl = null;
    const links = article.querySelectorAll('div[role="link"]');
    for (let i = 0; i < links.length; i++) {
      if (links[i].querySelector(SEL.userName) || links[i].querySelector(SEL.text)) { quoteEl = links[i]; break; }
    }
    const inQuote = (el) => !!(quoteEl && quoteEl.contains(el));

    let textEl = null;
    const texts = article.querySelectorAll(SEL.text);
    for (let i = 0; i < texts.length; i++) if (!inQuote(texts[i])) { textEl = texts[i]; break; }
    const text = textEl ? textOf(textEl).trim() : '';

    let id = null, author = null;
    const times = article.querySelectorAll('a[href*="/status/"] time');
    for (let i = 0; i < times.length; i++) {
      const a = times[i].closest('a');
      if (!a || inQuote(a)) continue;
      const m = (a.getAttribute('href') || '').match(/\/([^/]+)\/status\/(\d+)/);
      if (m) { author = m[1]; id = m[2]; break; }
    }
    if (!author) {
      const u = article.querySelector(SEL.userName + ' a[href^="/"]');
      if (u && !inQuote(u)) author = (u.getAttribute('href') || '').split('/')[1] || null;
    }
    if (!id) {
      if (!text && !author) return null;
      id = 'h' + SF.hash((author || '') + '\n' + text);   // promoted posts etc. have no permalink
    }

    const social = article.querySelector(SEL.social);
    const socialText = social ? social.textContent : '';
    let type = 'original';
    const focal = focalId();
    if (social && (/repost|retweet/i.test(socialText) || (social.closest('a') && !/pinned/i.test(socialText)))) type = 'repost';
    else if (quoteEl) type = 'quote';
    else if ((focal && id !== focal && /^\d+$/.test(id) && id > focal.padStart(id.length, '0')) || /Replying to\s*@/.test(article.textContent.slice(0, 400))) type = 'reply';

    return { id, author: author ? author.toLowerCase() : null, text, type, isFocal: !!focal && id === focal };
  }

  /* ───────────── classification ───────────── */
  function baseResult(info) {
    const key = info.id + '|' + info.text.length;
    let res = cache.get(key);
    if (!res) {
      if (info.author && SF.ALWAYS_TRUSTED.indexOf(info.author) >= 0) {
        res = { score: 0, band: 0, raw: 0, hits: [], modifiers: [{ label: 'Account is always trusted', effect: 'not scored' }], features: [], whitelisted: true };
      } else if (info.author && settings.whitelist.indexOf(info.author) >= 0) {
        res = { score: 0, band: 0, raw: 0, hits: [], modifiers: [{ label: 'Account is on your whitelist', effect: 'not scored' }], features: [], whitelisted: true };
      } else {
        res = classifier.classify({ text: info.text, author: info.author, isReply: info.type === 'reply' });
      }
      cache.set(key, res);
      if (cache.size > 3000) cache.delete(cache.keys().next().value);
      diag.classified++;
      maybeAskAI(key, info, res);
    }
    return res;
  }

  function maybeAskAI(key, info, res) {
    if (!settings.aiAssist || ai.available === false || res.whitelisted || res.ai != null) return;
    if (res.score < 15 || res.score > 80 || info.text.length < 60) return;
    if (ai.queue.length > 25) return;
    ai.queue.push({ key, text: info.text });
    pumpAI();
  }

  function pumpAI() {
    if (ai.busy || !ai.queue.length || dead) return;
    const job = ai.queue.shift();
    ai.busy = true;
    chrome.runtime.sendMessage({ type: 'aiClassify', text: job.text }).then((r) => {
      if (r && r.status === 'ok' && typeof r.score === 'number') {
        const cur = cache.get(job.key);
        if (cur && cur.ai == null) { cache.set(job.key, SF.blendAI(cur, r.score)); renderRev++; schedule(); }
        ai.available = true;
      } else if (r && (r.status === 'unavailable' || r.status === 'unsupported' || r.status === 'error')) {
        ai.available = false; ai.queue.length = 0;      // fall back to heuristics only
      }
    }).catch((e) => { ai.available = false; ai.queue.length = 0; logError('ai', e); })
      .finally(() => { ai.busy = false; setTimeout(pumpAI, 50); });
  }

  /* ───────────── analytics reporting (unique posts only) ───────────── */
  function report(info, res, hidden) {
    const prev = reported.get(info.id) || 0;
    const want = 1 | (hidden ? 2 : 0);
    if ((prev & want) === want) return;
    reported.set(info.id, prev | want);
    if (reported.size > 6000) reported.delete(reported.keys().next().value);
    pendingReports.push({
      id: info.id, score: res.score, type: info.type, hidden: !!hidden,
      hits: res.hits.filter((h) => h.cat !== 'feedback' && h.cat !== 'ai').slice(0, 8).map((h) => h.id)
    });
    if (!reportTimer) reportTimer = setTimeout(flushReports, 1000);
  }

  function flushReports() {
    reportTimer = null;
    if (!pendingReports.length || dead) return;
    const posts = pendingReports;
    pendingReports = [];
    try {
      chrome.runtime.sendMessage({ type: 'report', posts }).then(
        () => { diag.backgroundOk = true; },
        (e) => { diag.backgroundOk = false; logError('report', e); }
      );
    } catch (e) { diag.backgroundOk = false; logError('report', e); }
  }

  /* ───────────── rendering ───────────── */
  function el(tag, cls, text) {
    const n = DOC.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function swallow(node, handler) {
    node.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); handler(e); });
    for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'auxclick', 'dblclick']) {
      node.addEventListener(t, (e) => e.stopPropagation());
    }
  }

  function clearUI(article) {
    const host = article.parentElement;
    article.classList.remove('sf-dim', 'sf-revealed', 'sf-collapsed');
    article.style.removeProperty('--sf-opacity');
    article.style.removeProperty('--sf-gray');
    if (host) {
      host.classList.remove('sf-host', 'sf-gone');
      const kids = host.children;
      for (let i = kids.length - 1; i >= 0; i--) if (kids[i].classList.contains('sf-ui')) kids[i].remove();
    }
  }

  function removeAllUI() {
    DOC.querySelectorAll('.sf-ui').forEach((n) => n.remove());
    DOC.querySelectorAll('.sf-dim, .sf-revealed, .sf-collapsed').forEach((n) => {
      n.classList.remove('sf-dim', 'sf-revealed', 'sf-collapsed');
      n.style.removeProperty('--sf-opacity');
      n.style.removeProperty('--sf-gray');
    });
    DOC.querySelectorAll('.sf-host, .sf-gone').forEach((n) => n.classList.remove('sf-host', 'sf-gone'));
  }

  function opacityFor(score) {
    // The 80% darkening comes from the black overlay, the same for every score; the post itself is not made transparent.
    return (1).toFixed(2);
  }

  function grayFor(score) {
    // Colour is fully drained for every flagged post.
    return (1).toFixed(2);
  }

  /** Is there free space to the right of the timeline column for the badge? */
  function gutterAvailable(host) {
    if (settings.badgePosition === 'inside') return false;
    const key = root.innerWidth + '|' + location.pathname;
    if (gutter.key === key) return gutter.ok;
    const hr = host.getBoundingClientRect();
    if (!hr.width) return false;
    let ok = true;
    const side = DOC.querySelector(SEL.sidebar);
    const sr = side ? side.getBoundingClientRect() : null;
    const limit = sr && sr.width ? sr.left : root.innerWidth;
    if (limit - hr.right < 38) ok = false;
    for (let n = host; ok && n && n !== DOC.body && n !== DOC.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.overflowX !== 'visible' || /paint|strict|content/.test(cs.contain || '')) ok = false;
    }
    gutter = { key, ok };
    return ok;
  }

  function eyeIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = DOC.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const p = DOC.createElementNS(ns, 'path');
    p.setAttribute('d', 'M12 5C6.5 5 2.7 9.1 1.5 12c1.2 2.9 5 7 10.5 7s9.3-4.1 10.5-7C21.3 9.100 17.5 5 12 5zm0 11.500a4.500 4.500 0 110-9 4.500 4.500 0 010 9zm0-2.500a2 2 0 100-4 2 2 0 000 4z');
    svg.appendChild(p);
    return svg;
  }

  function buildBadge(article, info, res) {
    const host = article.parentElement;
    const wrap = el('div', 'sf-ui sf-badge sf-b' + res.band);
    const chip = el('button', 'sf-chip', String(res.score));
    chip.type = 'button';
    chip.title = 'AI-slop score ' + res.score + '/100 — ' + SF.BANDS[res.band].label + '. Click for details.';
    chip.setAttribute('aria-label', chip.title);
    swallow(chip, () => togglePopover(chip, article, info, res));
    const eye = el('button', 'sf-eye');
    eye.type = 'button';
    const isRevealed = revealed.has(info.id);
    eye.title = isRevealed ? 'Fade this post again' : 'Reveal this post';
    eye.setAttribute('aria-label', eye.title);
    eye.setAttribute('aria-pressed', String(isRevealed));
    eye.appendChild(eyeIcon());
    swallow(eye, () => { toggleReveal(info.id); });
    wrap.appendChild(chip);
    wrap.appendChild(eye);

    if (gutterAvailable(host)) {
      wrap.dataset.pos = 'gutter';
    } else {
      wrap.dataset.pos = 'inside';
      const av = article.querySelector(SEL.avatar);
      if (av) {
        const ar = av.getBoundingClientRect(), hr = host.getBoundingClientRect();
        if (ar.width) {
          wrap.style.top = Math.round(ar.bottom - hr.top + 6) + 'px';
          wrap.style.left = Math.round(ar.left - hr.left + ar.width / 2) + 'px';
        }
      }
    }
    return wrap;
  }

  function buildPlaceholder(info, res) {
    const box = el('div', 'sf-ui sf-placeholder sf-b' + res.band);
    box.appendChild(el('span', 'sf-dot'));
    const label = el('span', 'sf-ph-text', 'Hidden as AI content · score ' + res.score);
    box.appendChild(label);
    const top = res.hits.find((h) => h.cat !== 'feedback' && h.cat !== 'ai');
    if (top) box.appendChild(el('span', 'sf-ph-why', top.label));
    const btn = el('button', 'sf-ph-btn', 'Show post');
    btn.type = 'button';
    swallow(btn, () => { toggleReveal(info.id, true); });
    box.appendChild(btn);
    swallow(box, () => {});
    return box;
  }

  function render(article, info, res) {
    clearUI(article);
    if (!settings.enabled) return;
    const host = article.parentElement;
    const mode = settings.mode;
    const shouldHide = mode === 'hide' && res.score >= settings.hideThreshold && !revealed.has(info.id) && !info.isFocal;
    report(info, res, shouldHide);
    if (mode === 'monitor' || res.score < SF.FLAG_MIN || !host) return;

    if (shouldHide) {
      if (settings.hideCompletely) { host.classList.add('sf-gone'); return; }
      article.classList.add('sf-collapsed');
      host.classList.add('sf-host');
      host.appendChild(buildPlaceholder(info, res));
      return;
    }
    host.classList.add('sf-host');
    article.classList.add('sf-dim');
    article.style.setProperty('--sf-opacity', opacityFor(res.score));
    article.style.setProperty('--sf-gray', grayFor(res.score));
    if (revealed.has(info.id)) article.classList.add('sf-revealed');
    else {
      // Pink "AI Content" cover with a Reveal button. The cover itself ignores the pointer; only the button takes clicks.
      const cover = el('div', 'sf-ui sf-overlay sf-b' + res.band);
      // One button: the "AI Content" label itself reveals the post. It sits at the top so long posts still show it.
      const show = el('button', 'sf-overlay-btn');
      show.type = 'button';
      show.title = 'Reveal this post';
      show.setAttribute('aria-label', 'AI content. Reveal this post');
      show.appendChild(el('span', 'sf-overlay-label', 'AI Content'));
      show.appendChild(el('span', 'sf-overlay-hint', 'Reveal'));
      swallow(show, () => { toggleReveal(info.id, true); });
      cover.appendChild(show);
      host.appendChild(cover);
    }
    host.appendChild(buildBadge(article, info, res));
  }

  function toggleReveal(id, force) {
    if (force || !revealed.has(id)) revealed.add(id); else revealed.delete(id);
    closePopover();
    renderRev++;
    scan();
  }

  /* ───────────── explanation popover ───────────── */
  function closePopover() {
    if (openPop) { openPop.node.remove(); openPop = null; }
  }

  function togglePopover(anchor, article, info, res) {
    if (openPop && openPop.id === info.id) { closePopover(); return; }
    closePopover();
    const pop = el('div', 'sf-ui sf-pop');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Why this post was flagged');

    const head = el('div', 'sf-pop-head');
    head.appendChild(el('span', 'sf-pop-score sf-b' + res.band, String(res.score)));
    const ht = el('div', 'sf-pop-title');
    ht.appendChild(el('strong', null, SF.BANDS[res.band].label));
    ht.appendChild(el('small', null, 'Heuristic suspicion — not proof of AI authorship'));
    head.appendChild(ht);
    pop.appendChild(head);

    const list = el('ul', 'sf-pop-list');
    const shown = res.hits.slice(0, 7);
    for (const h of shown) {
      const li = el('li');
      const main = el('div', 'sf-pop-ind');
      main.appendChild(el('span', null, h.label));
      if (h.detail && h.cat !== 'feedback') main.appendChild(el('em', null, '“' + h.detail + '”'));
      li.appendChild(main);
      if (h.points) li.appendChild(el('b', null, '+' + Math.round(h.points)));
      list.appendChild(li);
    }
    if (!shown.length) list.appendChild(el('li', null, 'No specific pattern — score comes from your feedback.'));
    pop.appendChild(list);
    if (res.hits.length > shown.length) pop.appendChild(el('div', 'sf-pop-more', '+' + (res.hits.length - shown.length) + ' more indicators'));

    if (res.modifiers && res.modifiers.length) {
      const mods = el('ul', 'sf-pop-mods');
      for (const m of res.modifiers) {
        const li = el('li');
        li.appendChild(el('span', null, m.label));
        li.appendChild(el('b', null, m.effect));
        mods.appendChild(li);
      }
      pop.appendChild(mods);
    }

    const acts = el('div', 'sf-pop-actions');
    const mk = (label, title, fn, cls) => {
      const b = el('button', 'sf-btn' + (cls ? ' ' + cls : ''), label);
      b.type = 'button'; b.title = title;
      swallow(b, fn);
      acts.appendChild(b);
    };
    mk(revealed.has(info.id) ? 'Fade again' : 'Keep visible', 'Toggle full visibility for this post', () => toggleReveal(info.id));
    mk('Not slop', 'Report a false positive. Sloplicker learns from this.', () => feedback(info, res, 'ok'), 'sf-primary');
    mk('It is slop', 'Confirm. Sloplicker learns from this.', () => feedback(info, res, 'slop'));
    if (info.author) mk('Trust @' + info.author, 'Never score posts from this account', () => whitelist(info.author));
    pop.appendChild(acts);
    swallow(pop, () => {});

    DOC.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    const pw = pop.offsetWidth || 320;
    let left = r.left + root.scrollX - (pw - r.width);
    if (r.left < root.innerWidth / 2) left = r.left + root.scrollX;
    left = Math.max(8 + root.scrollX, Math.min(left, root.scrollX + root.innerWidth - pw - 8));
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(r.bottom + root.scrollY + 6) + 'px';
    openPop = { id: info.id, node: pop, article };
  }

  function toast(message) {
    DOC.querySelectorAll('.sf-toast').forEach((n) => n.remove());
    const t = el('div', 'sf-ui sf-toast', message);
    t.setAttribute('role', 'status');
    DOC.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  /* ───────────── feedback & whitelist ───────────── */
  function feedback(info, res, verdict) {
    closePopover();
    overrides[info.id] = verdict;               // optimistic; storage.onChanged confirms
    if (verdict === 'ok') revealed.add(info.id);
    renderRev++;
    scan();
    chrome.runtime.sendMessage({ type: 'feedback', id: info.id, verdict, features: res.features || [] })
      .catch((e) => logError('feedback', e));
    toast(verdict === 'ok' ? 'Marked as not slop. Sloplicker will learn from this.' : 'Marked as slop. Sloplicker will learn from this.');
  }

  function whitelist(handle) {
    closePopover();
    const h = SF.cleanHandle(handle);
    if (!h) return;
    chrome.storage.local.get(K.settings).then((s) => {
      const cur = SF.withDefaults(s[K.settings]);
      if (cur.whitelist.indexOf(h) < 0) cur.whitelist = cur.whitelist.concat([h]);
      const out = {}; out[K.settings] = cur;
      return chrome.storage.local.set(out);
    }).then(() => toast('@' + h + ' will no longer be scored.')).catch((e) => logError('whitelist', e));
  }

  /* ───────────── scanning ───────────── */
  function syncTheme() {
    const bg = getComputedStyle(DOC.body).backgroundColor;
    if (bg === lastBg) return;
    lastBg = bg;
    const m = bg.match(/[\d.]+/g) || [255, 255, 255];
    const lum = 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2];
    const transparent = m.length > 3 && Number(m[3]) === 0;
    DOC.documentElement.dataset.sfTheme = !transparent && lum < 128 ? 'dark' : 'light';
    DOC.documentElement.style.setProperty('--sf-page-bg', transparent ? '#fff' : bg);
  }

  function processArticle(article) {
    const info = extract(article);
    if (!info) return;
    const key = info.id + '|' + info.text.length;
    const t = tracked.get(article);
    if (t && t.key === key && t.rev === renderRev) {
      // X sometimes re-creates the wrapper; make sure our badge is still attached.
      if (!t.ui || t.ui.isConnected) return;
    }
    discovered.add(info.id);
    if (discovered.size > 20000) discovered.clear();
    const res = SF.applyOverride(baseResult(info), overrides[info.id]);
    render(article, info, res);
    const host = article.parentElement;
    let ui = null;
    if (host) for (let i = 0; i < host.children.length; i++) if (host.children[i].classList.contains('sf-ui')) ui = host.children[i];
    tracked.set(article, { key, rev: renderRev, ui });
  }

  function scan() {
    scanTimer = null;
    if (!alive() || !ready) return;
    const t0 = performance.now();
    try {
      syncTheme();
      diag.timelineFound = !!DOC.querySelector(SEL.primary);
      const arts = DOC.querySelectorAll(SEL.article);
      diag.articlesInDom = arts.length;
      if (!settings.enabled) {
        if (DOC.querySelector('.sf-ui, .sf-dim, .sf-gone')) removeAllUI();
      } else {
        for (let i = 0; i < arts.length; i++) {
          try { processArticle(arts[i]); } catch (e) { logError('classify', e); }
        }
      }
      if (openPop && !openPop.article.isConnected) closePopover();
    } catch (e) { logError('scan', e); }
    diag.lastScan = Date.now();
    diag.lastScanMs = Math.round((performance.now() - t0) * 10) / 10;
    diag.scans++;
  }

  function schedule() {
    if (!scanTimer && !dead) scanTimer = setTimeout(scan, 120);
  }

  function rebuild() {
    classifier = SF.createClassifier({ sensitivity: settings.sensitivity, customPhrases: settings.customPhrases, model });
    cache.clear();
    gutter.key = '';
    renderRev++;
    schedule();
  }

  /* ───────────── wiring ───────────── */
  const observer = new MutationObserver((muts) => {
    for (let i = 0; i < muts.length; i++) {
      const m = muts[i];
      if (m.addedNodes.length === 0 && m.removedNodes.length === 0) continue;
      const tgt = m.target;
      if (tgt.nodeType === 1 && tgt.classList && tgt.classList.contains('sf-ui')) continue;
      schedule();
      return;
    }
  });

  function onStorage(changes, area) {
    if (area !== 'local' || !alive()) return;
    let needRebuild = false, needRender = false;
    if (changes[K.settings]) {
      const next = SF.withDefaults(changes[K.settings].newValue);
      const sig = (s) => JSON.stringify([s.sensitivity, s.customPhrases, s.whitelist, s.aiAssist]);
      if (sig(next) !== sig(settings)) needRebuild = true;
      if (next.aiAssist && !settings.aiAssist) ai.available = null;
      settings = next;
      needRender = true;
    }
    if (changes[K.model]) { model = changes[K.model].newValue || null; needRebuild = true; }
    if (changes[K.overrides]) { overrides = changes[K.overrides].newValue || {}; needRender = true; }
    if (needRebuild) rebuild();
    else if (needRender) { gutter.key = ''; renderRev++; closePopover(); schedule(); }
  }

  function onMessage(msg, sender, sendResponse) {
    if (!msg || !alive()) return false;
    if (msg.type === 'diag') {
      sendResponse(Object.assign({}, diag, {
        pageType: pageType(), discovered: discovered.size, enabled: settings.enabled, mode: settings.mode,
        cacheSize: cache.size, aiAvailable: ai.available, errors: diag.errors.slice(-10)
      }));
      return false;
    }
    if (msg.type === 'rescan') { rebuild(); sendResponse({ ok: true }); return false; }
    if (msg.type === 'ctx') {
      const article = lastCtxArticle && lastCtxArticle.isConnected ? lastCtxArticle : null;
      const info = article && extract(article);
      if (!info) { toast('Right-click directly on a post to use Sloplicker.'); return false; }
      if (msg.action === 'whitelist') { if (info.author) whitelist(info.author); }
      else feedback(info, baseResult(info), msg.action);
      return false;
    }
    return false;
  }

  function onContextMenu(e) {
    const t = e.target;
    lastCtxArticle = t && t.closest ? t.closest(SEL.article) : null;
  }
  function onDocClick(e) {
    if (openPop && !openPop.node.contains(e.target)) closePopover();
  }
  function onKey(e) { if (e.key === 'Escape') closePopover(); }
  function onResize() { gutter.key = ''; renderRev++; schedule(); }

  function teardown() {
    if (dead) return;
    dead = true;
    diag.active = false;
    observer.disconnect();
    if (scanTimer) clearTimeout(scanTimer);
    if (reportTimer) clearTimeout(reportTimer);
    DOC.removeEventListener('contextmenu', onContextMenu, true);
    DOC.removeEventListener('click', onDocClick, true);
    DOC.removeEventListener('keydown', onKey, true);
    root.removeEventListener('resize', onResize);
    root.removeEventListener('popstate', schedule);
    try { chrome.storage.onChanged.removeListener(onStorage); chrome.runtime.onMessage.removeListener(onMessage); } catch (e) { /* context gone */ }
    // Only clean the page if no newer instance has taken over.
    if (DOC.documentElement.dataset.sfInstance === INSTANCE) removeAllUI();
  }

  function start() {
    chrome.storage.onChanged.addListener(onStorage);
    chrome.runtime.onMessage.addListener(onMessage);
    DOC.addEventListener('contextmenu', onContextMenu, true);
    DOC.addEventListener('click', onDocClick, true);
    DOC.addEventListener('keydown', onKey, true);
    root.addEventListener('resize', onResize);
    root.addEventListener('popstate', schedule);
    observer.observe(DOC.body || DOC.documentElement, { childList: true, subtree: true });

    chrome.storage.local.get([K.settings, K.model, K.overrides]).then((s) => {
      settings = SF.withDefaults(s[K.settings]);
      model = s[K.model] || null;
      overrides = s[K.overrides] || {};
      ready = true;
      rebuild();
    }).catch((e) => { logError('storage', e); ready = true; rebuild(); });
  }

  start();
  SF._content = { scan, diag, teardown, extract };
})(typeof globalThis !== 'undefined' ? globalThis : self);
