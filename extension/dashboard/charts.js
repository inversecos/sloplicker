/* Sloplicker — dashboard/charts.js
 * Small dependency-free SVG charts. Colours come from CSS custom properties
 * (--series-1/2, --band-0..3, --grid, --axis) so light/dark swap in one place.
 * Every chart has a hover layer; text always uses the page's text colours.
 */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';

  function svg(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function h(tag, cls, text, parent) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function niceMax(v) {
    if (v <= 0) return 4;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 4 ? 4 : f <= 5 ? 5 : 10) * p;
  }
  const num = (n) => Number(n).toLocaleString();

  function frame(container, height) {
    container.textContent = '';
    container.classList.add('chart');
    const W = Math.max(280, container.clientWidth || 600);
    const H = height || 220;
    const m = { l: 40, r: 14, t: 10, b: 24 };
    const el = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', height: H, role: 'img' }, container);
    const tip = h('div', 'chart-tip', null, container);
    tip.hidden = true;
    const showTip = (x, y, build) => {
      tip.textContent = '';
      build(tip);
      tip.hidden = false;
      const tw = tip.offsetWidth, cw = container.clientWidth;
      const px = (x / W) * cw;
      tip.style.left = Math.max(0, Math.min(cw - tw, px + (px > cw / 2 ? -tw - 12 : 12))) + 'px';
      tip.style.top = Math.max(0, y) + 'px';
    };
    const hideTip = () => { tip.hidden = true; };
    return { el, W, H, m, iw: W - m.l - m.r, ih: H - m.t - m.b, showTip, hideTip };
  }

  function yAxis(f, max, suffix) {
    for (let i = 0; i <= 4; i++) {
      const v = (max / 4) * i;
      const y = f.m.t + f.ih - (f.ih * i) / 4;
      svg('line', { x1: f.m.l, x2: f.W - f.m.r, y1: y, y2: y, class: i === 0 ? 'axis' : 'grid' }, f.el);
      const label = v >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'k' : String(Math.round(v * 10) / 10);
      svg('text', { x: f.m.l - 6, y: y + 4, class: 'tick', 'text-anchor': 'end' }, f.el).textContent = label + (suffix || '');
    }
  }

  function xLabels(f, rows, xOf) {
    const every = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(f.iw / 64))));
    rows.forEach((r, i) => {
      if ((rows.length - 1 - i) % every !== 0) return;
      svg('text', { x: xOf(i), y: f.H - 6, class: 'tick', 'text-anchor': 'middle' }, f.el).textContent = r.label;
    });
  }

  function tipRows(tip, title, rows) {
    h('div', 'tip-title', title, tip);
    for (const r of rows) {
      const line = h('div', 'tip-row', null, tip);
      if (r.color) { const sw = h('span', 'swatch', null, line); sw.style.background = r.color; }
      h('span', 'tip-name', r.name, line);
      h('b', null, r.value, line);
    }
  }

  function legend(container, items) {
    const l = h('div', 'legend', null, null);
    for (const it of items) {
      const s = h('span', 'legend-item', null, l);
      const sw = h('span', 'swatch', null, s);
      sw.style.background = it.color;
      h('span', null, it.name, s);
    }
    container.insertBefore(l, container.firstChild);
  }

  /** Path for a bar with only its top corners rounded. */
  function topRounded(x, y, w, hh, r) {
    r = Math.min(r, hh, w / 2);
    return 'M' + x + ',' + (y + hh) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
      'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + hh) + 'Z';
  }

  const Charts = {
    /**
     * Two-series stacked columns (unflagged below, flagged on top).
     * rows: [{ label, scanned, flagged }]
     */
    stacked(container, rows) {
      const f = frame(container, 230);
      const max = niceMax(Math.max(1, ...rows.map((r) => r.scanned)));
      yAxis(f, max);
      const step = f.iw / rows.length;
      const bw = Math.max(3, Math.min(24, step - 4));
      const xOf = (i) => f.m.l + step * i + step / 2;
      const yOf = (v) => f.m.t + f.ih - (v / max) * f.ih;
      const hi = svg('rect', { class: 'hover-col', y: f.m.t, height: f.ih, width: step, visibility: 'hidden' }, f.el);
      rows.forEach((r, i) => {
        const un = r.scanned - r.flagged;
        const x = xOf(i) - bw / 2;
        const base = f.m.t + f.ih;
        const hu = (un / max) * f.ih, hf = (r.flagged / max) * f.ih;
        if (un > 0) {
          if (r.flagged > 0) svg('rect', { x, y: base - hu, width: bw, height: hu, fill: 'var(--series-1)' }, f.el);
          else svg('path', { d: topRounded(x, base - hu, bw, hu, 4), fill: 'var(--series-1)' }, f.el);
        }
        if (r.flagged > 0) {
          const gap = un > 0 ? 2 : 0;       // 2px surface gap between stacked fills
          const hh = Math.max(1, hf - gap);
          svg('path', { d: topRounded(x, base - hu - gap - hh, bw, hh, 4), fill: 'var(--series-2)' }, f.el);
        }
        const hit = svg('rect', { x: f.m.l + step * i, y: f.m.t, width: step, height: f.ih, fill: 'transparent' }, f.el);
        hit.addEventListener('mouseenter', () => {
          hi.setAttribute('x', f.m.l + step * i); hi.setAttribute('visibility', 'visible');
          f.showTip(xOf(i), 8, (t) => tipRows(t, r.label, [
            { name: 'Flagged', value: num(r.flagged), color: 'var(--series-2)' },
            { name: 'Not flagged', value: num(un), color: 'var(--series-1)' },
            { name: 'Share flagged', value: r.scanned ? r.pct.toFixed(1) + '%' : '–' }
          ]));
        });
        hit.addEventListener('mouseleave', () => { hi.setAttribute('visibility', 'hidden'); f.hideTip(); });
      });
      xLabels(f, rows, xOf);
      legend(container, [{ name: 'Not flagged', color: 'var(--series-1)' }, { name: 'Flagged', color: 'var(--series-2)' }]);
      f.el.setAttribute('aria-label', 'Flagged and unflagged posts per period');
    },

    /** Single-series line of the share flagged (%). Periods with no posts leave a gap. */
    line(container, rows) {
      const f = frame(container, 200);
      const vals = rows.map((r) => (r.scanned ? r.pct : null));
      const max = Math.min(100, niceMax(Math.max(4, ...vals.map((v) => v || 0))));
      yAxis(f, max, '%');
      const step = rows.length > 1 ? f.iw / (rows.length - 1) : 0;
      const xOf = (i) => (rows.length > 1 ? f.m.l + step * i : f.m.l + f.iw / 2);
      const yOf = (v) => f.m.t + f.ih - (v / max) * f.ih;
      let d = '', pen = false, last = -1;
      vals.forEach((v, i) => {
        if (v == null) { pen = false; return; }
        d += (pen ? 'L' : 'M') + xOf(i).toFixed(1) + ',' + yOf(v).toFixed(1);
        pen = true; last = i;
      });
      if (d) svg('path', { d, class: 'line', stroke: 'var(--series-1)' }, f.el);
      // isolated points (no neighbours) still need a visible mark
      vals.forEach((v, i) => {
        if (v == null) return;
        const lone = (i === 0 || vals[i - 1] == null) && (i === vals.length - 1 || vals[i + 1] == null);
        if (lone || i === last) svg('circle', { cx: xOf(i), cy: yOf(v), r: 4, fill: 'var(--series-1)', class: 'ring' }, f.el);
      });
      if (last >= 0) {
        const lx = xOf(last), ly = yOf(vals[last]);
        const anchor = lx > f.W - 60 ? 'end' : 'start';
        // Keep the label clear of the line: below the point when the line arrives from above.
        const prev = last > 0 ? vals[last - 1] : null;
        const below = prev != null && prev > vals[last] && ly + 18 < f.m.t + f.ih;
        svg('text', { x: lx + (anchor === 'end' ? -8 : 8), y: below ? ly + 18 : Math.max(12, ly - 10), class: 'direct', 'text-anchor': anchor }, f.el)
          .textContent = vals[last].toFixed(1) + '%';
      }
      const cross = svg('line', { class: 'crosshair', y1: f.m.t, y2: f.m.t + f.ih, visibility: 'hidden' }, f.el);
      const dot = svg('circle', { r: 5, fill: 'var(--series-1)', class: 'ring', visibility: 'hidden' }, f.el);
      const hit = svg('rect', { x: f.m.l, y: f.m.t, width: f.iw, height: f.ih, fill: 'transparent' }, f.el);
      hit.addEventListener('mousemove', (e) => {
        const box = f.el.getBoundingClientRect();
        const px = ((e.clientX - box.left) / box.width) * f.W;
        const i = Math.max(0, Math.min(rows.length - 1, step ? Math.round((px - f.m.l) / step) : 0));
        const r = rows[i];
        cross.setAttribute('x1', xOf(i)); cross.setAttribute('x2', xOf(i)); cross.setAttribute('visibility', 'visible');
        if (vals[i] != null) { dot.setAttribute('cx', xOf(i)); dot.setAttribute('cy', yOf(vals[i])); dot.setAttribute('visibility', 'visible'); }
        else dot.setAttribute('visibility', 'hidden');
        f.showTip(xOf(i), 8, (t) => tipRows(t, r.label, [
          { name: 'Share flagged', value: r.scanned ? r.pct.toFixed(1) + '%' : 'no posts', color: 'var(--series-1)' },
          { name: 'Posts scanned', value: num(r.scanned) }
        ]));
      });
      hit.addEventListener('mouseleave', () => { cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); f.hideTip(); });
      xLabels(f, rows, xOf);
      f.el.setAttribute('aria-label', 'Share of posts flagged per period');
    },

    /** Score histogram: 10 bins, one hue. */
    histogram(container, bins) {
      const f = frame(container, 200);
      const max = niceMax(Math.max(1, ...bins));
      yAxis(f, max);
      const total = bins.reduce((a, b) => a + b, 0);
      const step = f.iw / bins.length;
      const bw = Math.min(40, step - 2);          // 2px gap between adjacent bars
      const labels = bins.map((_, i) => i * 10 + '–' + (i === 9 ? 100 : i * 10 + 9));
      bins.forEach((v, i) => {
        const x = f.m.l + step * i + (step - bw) / 2;
        const hh = (v / max) * f.ih;
        let mark = null;
        if (v > 0) mark = svg('path', { d: topRounded(x, f.m.t + f.ih - hh, bw, hh, 4), fill: 'var(--series-1)' }, f.el);
        svg('text', { x: x + bw / 2, y: f.H - 6, class: 'tick', 'text-anchor': 'middle' }, f.el).textContent = step < 44 ? String(i * 10) : labels[i];
        const hit = svg('rect', { x: f.m.l + step * i, y: f.m.t, width: step, height: f.ih, fill: 'transparent' }, f.el);
        hit.addEventListener('mouseenter', () => {
          if (mark) mark.setAttribute('opacity', '0.8');
          f.showTip(x + bw / 2, 8, (t) => tipRows(t, 'Score ' + labels[i], [
            { name: 'Posts', value: num(v), color: 'var(--series-1)' },
            { name: 'Share of all posts', value: total ? ((v / total) * 100).toFixed(1) + '%' : '–' }
          ]));
        });
        hit.addEventListener('mouseleave', () => { if (mark) mark.removeAttribute('opacity'); f.hideTip(); });
      });
      f.el.setAttribute('aria-label', 'Distribution of AI-slop scores');
    },

    /** One proportional bar split into the four score bands, with a labelled legend. */
    bands(container, bands, names) {
      container.textContent = '';
      const total = bands.reduce((a, b) => a + b, 0);
      const bar = h('div', 'bandbar', null, container);
      const list = h('div', 'bandlegend', null, container);
      bands.forEach((v, i) => {
        const pct = total ? (v / total) * 100 : 0;
        if (v > 0) {
          const seg = h('div', 'bandseg', null, bar);
          seg.style.flex = v + ' 0 0';
          seg.style.background = 'var(--band-' + i + ')';
          seg.title = names[i] + ': ' + num(v) + ' (' + pct.toFixed(1) + '%)';
        }
        const row = h('div', 'bandrow', null, list);
        const sw = h('span', 'swatch', null, row);
        sw.style.background = 'var(--band-' + i + ')';
        h('span', 'grow', names[i], row);
        h('b', null, num(v), row);
        h('span', 'muted pct', total ? pct.toFixed(1) + '%' : '–', row);
      });
      if (!total) h('div', 'bandseg empty', null, bar);
    },

    /** Ranked horizontal bars with the value at the end of each row. */
    ranked(container, rows, emptyText) {
      container.textContent = '';
      if (!rows.length) { h('p', 'muted small', emptyText || 'Nothing detected yet.', container); return; }
      const max = Math.max(...rows.map((r) => r.count));
      for (const r of rows) {
        const row = h('div', 'rank', null, container);
        row.title = r.label + ': ' + num(r.count);
        const top = h('div', 'rank-top', null, row);
        h('span', 'rank-label', r.label, top);
        h('b', null, num(r.count), top);
        const track = h('div', 'rank-track', null, row);
        const fill = h('div', 'rank-fill', null, track);
        fill.style.width = Math.max(2, (r.count / max) * 100) + '%';
      }
    }
  };

  root.SFCharts = Charts;
})(globalThis);
