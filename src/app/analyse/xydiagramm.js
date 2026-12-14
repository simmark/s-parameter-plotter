// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// analyse/xydiagramm – Interaktives XY-Diagramm (SVG) für den Zeitbereich und andere abgeleitete Kurven.
// Bedienung: Mausrad zoomt X um den Zeiger (Umschalt: Y, Strg/Alt: beide) · Ziehen zieht ein Zoom-Rechteck · Umschalt+Ziehen
// oder mittlere Taste verschiebt · Doppelklick: automatische Skalierung · Klick setzt M1, dann M2, danach den näheren Marker ·
// Marker-Linien lassen sich ziehen · Zeiger zeigt die Werte aller Kurven an dieser Stelle.
// Die Ansicht (x0, x1, y0, y1) und die Marker gehören dem Aufrufer: onView(view | null) und onMarker(index, x) melden Änderungen.
// Marker wie im S-Tab (plot.js): Fahne „M1“ über dem Diagramm, aktiver Marker durchgezogen, die anderen gestrichelt, Punkte und Werte an
// den Kurven, Einrasten auf den nächsten Messpunkt der ersten sichtbaren Kurve. Greifen: an der Fahne oder wenige Pixel an der Linie;
// Pfeiltasten verschieben den aktiven Marker um einen Punkt (Umschalt: zehn). onActive(index) meldet den aktiven Marker.
import { esc } from '../basis/dom.js';

const W = 900, L = 62, R = 14, B = 38;
// Markerfarben wie im S-Tab (analyse/marker.js, plot.js)
const MARKER_COLORS = ['#2b2a27', '#c4622d', '#6a4fb3', '#1e7f78', '#a8780f', '#c2185b', '#2e7d32', '#3f51b5'];
const dashOf = d => Array.isArray(d) ? d.join(' ') : '6 4';

function nice(a, b, n) {
  if (!(b > a)) return [a];
  const step0 = (b - a) / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(m => m >= step0 * 0.999) || 10 * mag;
  const out = [];
  for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

// Auto range over the visible series (finite values only), with 5 % margin in Y.
function autoRange(series, hlines = []) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of series) {
    if (s.hidden || s.noAuto) continue;
    for (let i = 0; i < s.x.length; i++) {
      const x = s.x[i], y = s.y[i];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  for (const h of hlines) if (Number.isFinite(h.y)) { y0 = Math.min(y0, h.y); y1 = Math.max(y1, h.y); }
  if (!Number.isFinite(x0)) return { x0: 0, x1: 1, y0: 0, y1: 1 };
  if (x1 - x0 < 1e-15) { x0 -= 1; x1 += 1; }
  if (y1 - y0 < 1e-12) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * 0.05;
  return { x0, x1, y0: y0 - pad, y1: y1 + pad };
}

// Linear interpolation of a series at x (x ascending or descending), NaN outside.
function valueAt(s, x) {
  const n = s.x.length;
  if (n < 2) return NaN;
  const up = s.x[n - 1] >= s.x[0];
  let lo = 0, hi = n - 1;
  if (up ? (x < s.x[0] || x > s.x[n - 1]) : (x > s.x[0] || x < s.x[n - 1])) return NaN;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if ((s.x[mid] <= x) === up) lo = mid; else hi = mid; }
  const xa = s.x[lo], xb = s.x[hi], f = xb !== xa ? (x - xa) / (xb - xa) : 0;
  return s.y[lo] + (s.y[hi] - s.y[lo]) * f;
}

function mountXY(host, opts) {
  const o = { xFmt: v => String(+v.toPrecision(4)), yFmt: v => String(+v.toPrecision(4)), xLabel: '', yLabel: '', height: 340, series: [], bands: [], hlines: [], markers: [], active: 0, snap: true, ...opts };
  const T = o.onMarker ? 34 : 14;   // with markers there is room for the flags above the plot
  const H = o.height, auto = autoRange(o.series, o.hlines);
  let active = Math.max(0, Math.min(o.markers.length - 1, o.active | 0));
  let view = o.view && o.view.x1 > o.view.x0 && o.view.y1 > o.view.y0 ? { ...o.view } : { ...auto };
  let markers = o.markers.map(m => ({ ...m }));
  const legend = o.series.filter(s => s.name);
  host.innerHTML = '<figure class="xy-figure" data-no-i18n><div class="xy-wrap"><svg class="xy-chart mini-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.label || '') + '" tabindex="0"></svg>' +
    '<div class="xy-readout" hidden></div></div><ul class="mini-legend xy-legend">' +
    legend.map(s => '<li' + (s.hidden ? ' class="is-hidden"' : '') + '><i' + (s.dash ? ' class="dashed"' : '') + ' style="--c:' + s.color + '"></i>' + esc(s.name) + '</li>').join('') + '</ul>' +
    (o.hint ? '<figcaption class="xy-hint">' + esc(o.hint) + '</figcaption>' : '') + '</figure>';
  const svg = host.querySelector('svg'), readout = host.querySelector('.xy-readout');
  const sx = v => L + (v - view.x0) / (view.x1 - view.x0) * (W - L - R);
  const sy = v => T + (1 - (v - view.y0) / (view.y1 - view.y0)) * (H - T - B);
  const ix = px => view.x0 + (px - L) / (W - L - R) * (view.x1 - view.x0);
  const iy = py => view.y0 + (1 - (py - T) / (H - T - B)) * (view.y1 - view.y0);
  let box = null, hover = null;

  const colorOf = i => markers[i]?.color || MARKER_COLORS[i % MARKER_COLORS.length];
  const shown = () => o.series.filter(s => !s.hidden && s.name && s.x.length > 1);
  // nearest measured point of the first visible curve (magnetic snap, like the S tab)
  function snapX(x) {
    const s = o.series.find(t => !t.hidden && t.x.length > 1 && !t.noAuto);
    if (!o.snap || !s) return x;
    const n = s.x.length, up = s.x[n - 1] >= s.x[0];
    let lo = 0, hi = n - 1;
    if (up ? x <= s.x[0] : x >= s.x[0]) return s.x[0];
    if (up ? x >= s.x[hi] : x <= s.x[hi]) return s.x[hi];
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if ((s.x[mid] <= x) === up) lo = mid; else hi = mid; }
    return Math.abs(s.x[lo] - x) <= Math.abs(s.x[hi] - x) ? s.x[lo] : s.x[hi];
  }
  let tags = [];
  // flags above the plot (nearby flags step down so each one stays grabbable), lines, points on the curves and their values
  function drawMarkers() {
    tags = [];
    const list = markers.map((m, i) => ({ m, i })).filter(({ m }) => Number.isFinite(m.x) && m.x >= view.x0 && m.x <= view.x1);
    let g = '';
    const rows = [];
    for (const { m, i } of list.slice().sort((a, b) => a.m.x - b.m.x)) {
      const px = sx(m.x), w = m.name.length * 7 + 12;
      let row = 0;
      while (rows.some(r => r.row === row && Math.abs(r.px - px) < w + 2)) row++;
      rows.push({ px, row });
      m.row = row; m.w = w;
    }
    for (const { m, i } of list) {
      const px = sx(m.x), col = colorOf(i), on = i === active, w = m.w, x0 = Math.min(W - R - w, Math.max(L, px - w / 2)), y0 = T - 18 + m.row * 17;
      tags.push({ i, x0: x0 - 3, x1: x0 + w + 3, y0: y0 - 3, y1: y0 + 19 });
      g += '<g class="xy-marker' + (on ? ' is-active' : '') + '" data-marker="' + i + '" style="--mk:' + col + '">' +
        '<line class="xy-mline" x1="' + px.toFixed(1) + '" x2="' + px.toFixed(1) + '" y1="' + (y0 + 16) + '" y2="' + (H - B) + '"' + (on ? '' : ' stroke-dasharray="4 3"') + '/>' +
        '<line class="xy-hit" x1="' + px.toFixed(1) + '" x2="' + px.toFixed(1) + '" y1="' + T + '" y2="' + (H - B) + '"/>' +
        (on ? '<rect class="xy-halo" x="' + (x0 - 2).toFixed(1) + '" y="' + (y0 - 2) + '" width="' + (w + 4) + '" height="20" rx="5"/>' : '') +
        '<rect class="xy-tag" x="' + x0.toFixed(1) + '" y="' + y0 + '" width="' + w + '" height="16" rx="4"/><text class="xy-tagtext" x="' + (x0 + w / 2).toFixed(1) + '" y="' + (y0 + 11.5) + '" text-anchor="middle">' + esc(m.name) + '</text></g>';
    }
    const vis = shown();
    // points on the curves and (while the chart stays readable) their values
    g += '<g clip-path="url(#xy-clip-' + (o.id || 'c') + ')">';
    const labelled = vis.length && vis.length <= 4 ? list.filter(({ i }) => vis.length * list.length <= 6 || i === active) : [];
    for (const { m, i } of list) {
      const on = i === active;
      for (const s of vis) { const v = valueAt(s, m.x); if (Number.isFinite(v)) g += '<circle class="xy-dot" cx="' + sx(m.x).toFixed(1) + '" cy="' + sy(v).toFixed(1) + '" r="' + (on ? 4 : 3.4) + '" fill="' + s.color + '"/>'; }
    }
    for (const { m } of labelled) {
      const px = sx(m.x), items = vis.map(s => ({ s, v: valueAt(s, m.x) })).filter(a => Number.isFinite(a.v)).map(a => ({ ...a, py: sy(a.v) })).sort((a, b) => a.py - b.py);
      for (let k = 1; k < items.length; k++) items[k].py = Math.max(items[k].py, items[k - 1].py + 15);
      const over = items.length ? items.at(-1).py - (H - B - 8) : 0;
      if (over > 0) items.forEach(a => { a.py -= over; });
      for (const a of items) {
        const text = o.yFmt(a.v), tw = text.length * 6.6 + 10, left = px + 8 + tw > W - R, bx = left ? px - 8 - tw : px + 8, by = Math.max(T + 2, Math.min(H - B - 16, a.py - 7.5));
        g += '<g class="xy-val"><rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + tw.toFixed(1) + '" height="15" rx="3" stroke="' + a.s.color + '"/><text x="' + (bx + 5).toFixed(1) + '" y="' + (by + 10.8).toFixed(1) + '" fill="' + a.s.color + '">' + esc(text) + '</text></g>';
      }
    }
    return g + '</g>';
  }
  function markerAt(p) {
    for (const t of tags) if (p.px >= t.x0 && p.px <= t.x1 && p.py >= t.y0 && p.py <= t.y1) return t.i;
    if (p.py < T || p.py > H - B) return null;
    let best = null;
    markers.forEach((m, i) => { if (!Number.isFinite(m.x) || m.x < view.x0 || m.x > view.x1) return; const d = Math.abs(sx(m.x) - p.px); if (d <= 6 && (best === null || d < best.d)) best = { i, d }; });
    return best?.i ?? null;
  }

  function draw() {
    const xt = nice(view.x0, view.x1, 8), yt = nice(view.y0, view.y1, 6);
    let g = '<defs><clipPath id="xy-clip-' + (o.id || 'c') + '"><rect x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '"/></clipPath></defs>';
    g += '<rect class="xy-bg" x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '"/>';
    for (const v of xt) g += '<line class="grid" x1="' + sx(v).toFixed(1) + '" x2="' + sx(v).toFixed(1) + '" y1="' + T + '" y2="' + (H - B) + '"/><text class="axis" x="' + sx(v).toFixed(1) + '" y="' + (H - B + 15) + '" text-anchor="middle">' + esc(o.xFmt(v)) + '</text>';
    for (const v of yt) g += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(v).toFixed(1) + '" y2="' + sy(v).toFixed(1) + '"/><text class="axis" x="' + (L - 6) + '" y="' + (sy(v) + 4).toFixed(1) + '" text-anchor="end">' + esc(o.yFmt(v)) + '</text>';
    g += '<g clip-path="url(#xy-clip-' + (o.id || 'c') + ')">';
    for (const b of o.bands) {
      const a = sx(b.x0), z = sx(b.x1);
      g += '<rect class="xy-band" x="' + Math.min(a, z).toFixed(1) + '" y="' + T + '" width="' + Math.abs(z - a).toFixed(1) + '" height="' + (H - T - B) + '" style="--c:' + (b.color || '#2e7d4f') + '"/>';
      if (b.label && Math.abs(z - a) > 34) g += '<text class="xy-band-label" x="' + ((a + z) / 2).toFixed(1) + '" y="' + (T + 13) + '" text-anchor="middle">' + esc(b.label) + '</text>';
    }
    for (const h of o.hlines) g += '<line class="xy-hline" x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(h.y).toFixed(1) + '" y2="' + sy(h.y).toFixed(1) + '" stroke="' + (h.color || '#b8621b') + '"' + (h.dash ? ' stroke-dasharray="6 4"' : '') + '/>';
    for (const s of o.series) {
      if (s.hidden) continue;
      let d = '', pen = false;
      const n = s.x.length, step = Math.max(1, Math.floor(n / 3000));
      for (let i = 0; i < n; i += step) {
        const x = s.x[i], y = s.y[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) { pen = false; continue; }
        const px = sx(x), py = sy(Math.max(Math.min(y, view.y1 + 10 * (view.y1 - view.y0)), view.y0 - 10 * (view.y1 - view.y0)));
        d += (pen ? 'L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1); pen = true;
      }
      g += '<path class="series" d="' + d + '" stroke="' + s.color + '"' + (s.dash ? ' stroke-dasharray="' + dashOf(s.dash) + '"' : '') + (s.width ? ' stroke-width="' + s.width + '"' : '') + '/>';
    }
    g += '</g>';
    g += drawMarkers();
    if (hover && !box) g += '<line class="xy-cross" x1="' + hover.px.toFixed(1) + '" x2="' + hover.px.toFixed(1) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
    if (box) g += '<rect class="xy-box" x="' + Math.min(box.a, box.b) + '" y="' + Math.min(box.c, box.d) + '" width="' + Math.abs(box.b - box.a) + '" height="' + Math.abs(box.d - box.c) + '"/>';
    g += '<text class="axis xy-label" x="' + (W - R) + '" y="' + (H - 4) + '" text-anchor="end">' + esc(o.xLabel) + '</text><text class="axis xy-label" x="4" y="' + (T + 4) + '">' + esc(o.yLabel) + '</text>';
    svg.innerHTML = g;
  }
  function showReadout(px, py) {
    const x = ix(px), rows = o.series.filter(s => !s.hidden && s.name).map(s => [s, valueAt(s, x)]).filter(([, v]) => Number.isFinite(v));
    if (!rows.length) { readout.hidden = true; return; }
    readout.innerHTML = '<b>' + esc(o.xFmt(x)) + '</b>' + rows.map(([s, v]) => '<span><i style="--c:' + s.color + '"></i>' + esc(o.yFmt(v)) + '</span>').join('');
    readout.hidden = false;
    const rect = svg.getBoundingClientRect(), k = rect.width / W;
    readout.style.left = Math.min(px * k + 12, rect.width - readout.offsetWidth - 4) + 'px';
    readout.style.top = Math.max(4, py * k - readout.offsetHeight - 8) + 'px';
  }
  const local = e => { const r = svg.getBoundingClientRect(), k = W / r.width; return { px: (e.clientX - r.left) * k, py: (e.clientY - r.top) * k }; };
  let timer = null;
  const commit = () => { clearTimeout(timer); timer = setTimeout(() => o.onView?.({ ...view }), 250); };
  const setView = v => { if (v.x1 > v.x0 && v.y1 > v.y0 && Number.isFinite(v.x0 + v.x1 + v.y0 + v.y1)) { view = v; draw(); commit(); } };

  svg.addEventListener('wheel', e => {
    e.preventDefault();
    const { px, py } = local(e), f = Math.exp(Math.sign(e.deltaY) * 0.15), x = ix(px), y = iy(py), both = e.ctrlKey || e.altKey;
    const v = { ...view };
    if (!e.shiftKey || both) { v.x0 = x - (x - view.x0) * f; v.x1 = x + (view.x1 - x) * f; }
    if (e.shiftKey || both) { v.y0 = y - (y - view.y0) * f; v.y1 = y + (view.y1 - y) * f; }
    setView(v);
  }, { passive: false });
  let drag = null, clickTimer = null;
  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.button !== 1) return;
    const p = local(e), hit = o.onMarker ? markerAt(p) : null;
    svg.setPointerCapture(e.pointerId);
    if (hit !== null) { drag = { kind: 'marker', index: hit }; active = hit; o.onActive?.(hit); draw(); }
    else if (e.shiftKey || e.button === 1) drag = { kind: 'pan', p, view: { ...view } };
    else drag = { kind: 'box', p };
    e.preventDefault();
  });
  svg.addEventListener('pointermove', e => {
    const p = local(e);
    if (!drag) {
      hover = p.px >= L && p.px <= W - R ? p : null;
      const over = o.onMarker && markerAt(p) !== null;
      svg.classList.toggle('is-over-marker', !!over);
      draw(); if (hover && p.py >= T) showReadout(p.px, p.py); else readout.hidden = true; return;
    }
    if (drag.kind === 'marker') { markers[drag.index].x = snapX(ix(Math.max(L, Math.min(W - R, p.px)))); draw(); showReadout(sx(markers[drag.index].x), p.py); }
    else if (drag.kind === 'pan') {
      const dx = (p.px - drag.p.px) / (W - L - R) * (drag.view.x1 - drag.view.x0), dy = (p.py - drag.p.py) / (H - T - B) * (drag.view.y1 - drag.view.y0);
      view = { x0: drag.view.x0 - dx, x1: drag.view.x1 - dx, y0: drag.view.y0 + dy, y1: drag.view.y1 + dy }; draw();
    } else { box = { a: drag.p.px, b: p.px, c: drag.p.py, d: p.py }; draw(); }
  });
  const end = e => {
    if (!drag) return;
    const p = local(e), d = drag; drag = null;
    if (d.kind === 'marker') { o.onMarker?.(d.index, markers[d.index].x); return; }
    if (d.kind === 'pan') { commit(); return; }
    box = null;
    if (Math.abs(p.px - d.p.px) > 8 && Math.abs(p.py - d.p.py) > 8) {
      const xa = ix(Math.min(p.px, d.p.px)), xb = ix(Math.max(p.px, d.p.px)), ya = iy(Math.max(p.py, d.p.py)), yb = iy(Math.min(p.py, d.p.py));
      setView({ x0: xa, x1: xb, y0: ya, y1: yb });
    } else if (Math.abs(p.px - d.p.px) <= 4 && p.px >= L && p.px <= W - R && o.onMarker) {
      // click: first free marker, otherwise the nearer one
      // (delayed, so that a double click resets the view without moving a marker)
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => {
        let i = markers.findIndex(m => !Number.isFinite(m.x));
        if (i < 0) i = markers.reduce((best, m, k) => Math.abs(sx(m.x) - p.px) < Math.abs(sx(markers[best].x) - p.px) ? k : best, 0);
        if (i >= 0) { markers[i].x = snapX(ix(p.px)); active = i; o.onActive?.(i); draw(); o.onMarker(i, markers[i].x); }
      }, 280);
    } else draw();
  };
  svg.addEventListener('keydown', e => {
    if (!o.onMarker || !markers.length || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    const m = markers[active], s = o.series.find(t => !t.hidden && t.x.length > 1 && !t.noAuto);
    if (!m || !Number.isFinite(m.x) || !s) return;
    e.preventDefault();
    // index of the current point, then step (Shift: ten points); x of the curve may run in either direction
    let k = 0, best = Infinity;
    s.x.forEach((x, j) => { const d = Math.abs(x - m.x); if (d < best) { best = d; k = j; } });
    const dir = (e.key === 'ArrowRight' ? 1 : -1) * (s.x[s.x.length - 1] >= s.x[0] ? 1 : -1), j = Math.max(0, Math.min(s.x.length - 1, k + dir * (e.shiftKey ? 10 : 1)));
    m.x = s.x[j]; draw(); o.onMarker(active, m.x, { key: true });
  });
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', () => { drag = null; box = null; draw(); });
  svg.addEventListener('pointerleave', () => { if (!drag) { hover = null; readout.hidden = true; draw(); } });
  svg.addEventListener('dblclick', () => { clearTimeout(clickTimer); view = { ...auto }; draw(); clearTimeout(timer); o.onView?.(null); });
  draw();
  return { view: () => ({ ...view }), auto: () => ({ ...auto }), redraw: draw, setActive: i => { active = i; draw(); } };
}

export { mountXY, autoRange, valueAt, MARKER_COLORS };
