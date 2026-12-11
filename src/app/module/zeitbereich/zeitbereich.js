// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// module/zeitbereich – Tab „Zeitbereich“: Sprungantwort, TDR und Augendiagramm.
import { currentModes, traceLabel } from '../../analyse/kurven.js';
import { mountXY, valueAt } from '../../analyse/xydiagramm.js';
import { $, esc, insertHtml, toast } from '../../basis/dom.js';
import { hooks, registerActions, registerFileState, registerForms, registerView, slot } from '../../basis/erweiterung.js';
import { hz } from '../../basis/format.js';
import { computeCall, computeWorker } from '../../basis/rechnen.js';
import { lang, tx } from '../../basis/sprache.js';
import { state } from '../../basis/zustand.js';
import { persistSettings } from '../../dateien/einstellungen.js';
import { saveBlob } from '../../oberflaeche/export.js';
import { findSegments, segmentTable } from './abschnitte.js';
import { fileSpec, oppositeOf, otherFiles, parseSpec, tdCurve } from './kurven.js';

// ---------- Time domain (phase 5) and eye diagram (phase 6) ----------
const tdBlank = () => ({ row: '', col: '', mode: 'step', window: 'hann', rise: 0, tmax: 0, rate: 1e9, amp: 0.5, order: 7, eye: null, eyeKey: '', extra: [], m1: 0, m2: 0, axis: 'time', eps: 0, zNom: 0, zTol: 10, tr: {}, view: null, seg: true, mirrorT: 0, beta: 6, pro: {} });
const tdModes = () => currentModes();
function tdSource() {
  const t = state.time, modes = tdModes(), net = state.network;
  if (!net || !modes.length) return null;
  const keys = state.sKeys[state.basis] || [];
  if (!modes.some(m => m.key === t.row) || !modes.some(m => m.key === t.col)) {
    const pick = keys.map(k => k.split(':')).find(([r, c]) => r !== c && modes.some(m => m.key === r) && modes.some(m => m.key === c)) || keys.map(k => k.split(':'))[0] || [modes[Math.min(1, modes.length - 1)].key, modes[0].key];
    [t.row, t.col] = pick;
  }
  const n = modes.length, i = modes.findIndex(m => m.key === t.row), j = modes.findIndex(m => m.key === t.col);
  const mats = state.basis === 'mm' ? net.mm : net.se;
  const values = mats.map(s => s ? [s[2 * (i * n + j)], s[2 * (i * n + j) + 1]] : null);
  return { values, row: modes[i], col: modes[j], ref: modes[i].ref ?? 50, label: traceLabel(modes[i], modes[j]) };
}
// ---------- Curves, overlays, markers, length axis; slot 'time-eps' under the form: where εeff comes from (Pro: line model) ----------
// Curves come from module/zeitbereich/kurven.js: the open file ('mm|D1:D1') or other files of the session ('f:<name>|mm|D1:D1').
// Per curve (key 'main' or its spec): dt = shift [s], mirror = seen from the other end (t → T − t), hidden.
const OVERLAY_COLORS = ['#2c6fb6', '#2e7d4f', '#8a4fb5', '#b8621b', '#1d8a8a', '#a33b62'];
const C0 = 299792458;
const isReflection = src => !!src?.row && src.row.key === src.col.key;
const responseCache = new Map();
function tdOverlay(spec) {
  const t = state.time, src = tdCurve(spec);
  if (!src || src.pending || src.error) return src;
  const key = spec + '|' + optKey(t);
  const hit = responseCache.get(key);
  if (hit && hit.net === src.ctx.network) return hit.out;
  const grid = TD.resample(src.freq, src.values, { points: 4096 }), out = { src, resp: tdResponse(src.freq, src.values, grid, t, src) };
  responseCache.set(key, { net: src.ctx.network, out });
  if (responseCache.size > 16) responseCache.delete(responseCache.keys().next().value);
  return out;
}
// Round trip of the line between the two ends (2 × 50 % delay of the transmission), the default point to mirror a curve around.
function roundTrip(thruSpec) {
  const o = thruSpec && tdOverlay(thruSpec);
  if (!o?.resp) return NaN;
  const e = TD.edge(o.resp.step, o.resp.dt, o.resp.t0);
  return Number.isFinite(e.t50) && Math.abs(e.final) > 0.05 ? 2 * e.t50 : NaN;
}
// Offered overlays of the open file: every reflection, the curves chosen in the S tab and, with pairs, the single conductors between pairs.
function overlayOptions() {
  const net = state.network, out = [];
  if (!net) return out;
  for (const basis of ['mm', 'se']) {
    const modes = basis === 'mm' ? net.layout.mmModes : net.layout.seModes, keys = new Set();
    if (!modes.length) continue;
    modes.forEach(m => keys.add(m.key + ':' + m.key));
    (state.sKeys[basis] || []).forEach(k => keys.add(k));
    if (modes.length <= 8) modes.forEach(r => modes.forEach(c => keys.add(r.key + ':' + c.key)));
    if (basis === 'se') for (const a of state.config.pairs) for (const b of state.config.pairs) if (a !== b) { keys.add('P' + (b.p + 1) + ':P' + (a.p + 1)); keys.add('P' + (b.q + 1) + ':P' + (a.q + 1)); }
    for (const k of keys) { const s = tdCurve(basis + '|' + k); if (s?.values) out.push([basis + '|' + k, (basis === 'mm' ? 'Mixed Mode · ' : 'Single Ended · ') + s.label]); }
  }
  return out;
}
const overlayLabel = spec => { const c = tdCurve(spec); return c?.label || parseSpec(spec)?.file || spec; };
const mainSpec = () => state.basis + '|' + state.time.row + ':' + state.time.col;
const trOf = key => ({ dt: 0, mirror: false, hidden: false, ...(state.time.tr?.[key] || {}) });
let lastSeries = [], lastAxis = null;
// Transmission between the two ends of a reflection curve, for its mirror point: to the main curve's port, else to its opposite end.
function thruFor(key) {
  const spec = key === 'main' ? mainSpec() : key, p = parseSpec(spec), mp = parseSpec(mainSpec());
  if (!p || !mp) return null;
  if (p.rk !== mp.rk) return (p.file ? 'f:' + encodeURIComponent(p.file) + '|' : '') + p.basis + '|' + mp.rk + ':' + p.rk;
  return oppositeOf(spec)?.thru ?? null;
}

// Options of the transform (window, Kaiser β, Gaussian edge). Pro modules may compute the response themselves ('time-response':
// e.g. band-pass impulse) – they get the measured points and the low-pass grid and return a response object or nothing.
const tdOpts = t => ({ window: t.window, beta: Number.isFinite(t.beta) ? t.beta : 6, rise: t.rise });
const optKey = t => [t.window, t.beta, t.rise, t.mode, JSON.stringify(t.pro || {})].join('|');
function tdResponse(freq, values, grid, t, src) {
  for (const fn of hooks('time-response')) { const r = fn({ freq, values, grid, t, src, opts: tdOpts(t) }); if (r) return r; }
  return TD.responses(grid, tdOpts(t));
}
// Resolution of window and edge on the low-pass grid of this measurement (cached; depends only on fmax, window, β and edge).
let resCache = null;
function tdResolution(grid, t) {
  const key = grid.N + '|' + grid.df + '|' + t.window + '|' + t.beta + '|' + t.rise;
  if (resCache?.key !== key) resCache = { key, r: TD.resolution(grid.N, grid.df, tdOpts(t)) };
  return resCache.r;
}
// Result of the current settings, cached by a key of everything it depends on.
function tdCompute() {
  const t = state.time, src = tdSource();
  if (!src) return null;
  const key = [state.dataset.name, state.basis, t.row, t.col, optKey(t), state.layout.mmModes.length, state.network.mm.length].join('|');
  if (t.cache?.key === key) return t.cache;
  const freq = state.dataset.freq, sampling = TD.sampling(freq);
  const grid = TD.resample(freq, src.values, { points: 4096 });
  t.lastGrid = grid;
  const resp = tdResponse(freq, src.values, grid, t, src);
  const gd = TD.groupDelay(freq, src.values);
  t.cache = { key, src, sampling, grid, resp, gd, edge: TD.edge(resp.step, resp.dt, resp.t0) };
  t.eye = null;
  return t.cache;
}
const tdTime = v => Math.abs(v) >= 1e-6 ? (v * 1e6).toFixed(2) + ' µs' : Math.abs(v) >= 1e-9 ? (v * 1e9).toFixed(3) + ' ns' : (v * 1e12).toFixed(1) + ' ps';
function tdQuality(c) {
  const { sampling: q, grid, gd } = c, notes = [];
  if (q.kind === 'log') notes.push('Logarithmische Abtastung: Zwischen den Punkten wird linear interpoliert. Feine Strukturen im Zeitbereich (Reflexionen, Resonanzen) können fehlen. Für TDR und Augen eine dichte, lineare Messung verwenden.');
  if (q.kind === 'other') notes.push('Ungleichmäßige Abtastung: Zwischen den Punkten wird linear interpoliert.');
  if (q.points < 201) notes.push('Nur ' + q.points + ' Frequenzpunkte: Das Ergebnis ist eine grobe Näherung.');
  if (gd.guided) notes.push('Phasenschritte über 90° zwischen Punkten: Die Phase wurde über die Laufzeit-Kontinuität entfaltet (Annahme einer glatten Laufzeit).');
  if (grid.dcResidual > 0.3 && Math.abs(grid.re[0]) > 0.02) notes.push('Die zu f → 0 extrapolierte Phase liegt weit von 0° und 180°: Der Gleichanteil ist unsicher.');
  for (const fn of hooks('time-notes')) notes.push(...(fn(c, state.time) || []));
  return notes;
}
// Resolution of the window (measured on this grid, like the response-resolution table of a VNA) and the alias-free range 1/Δf of the
// measurement; with εeff / VF also in mm (reflection: half, round trip).
function resolutionFacts(c, q, t, refl) {
  if (t.mode === 'bandpass' || !c.grid) return '';
  const r = tdResolution(c.grid, t), v = t.eps >= 1 ? C0 / Math.sqrt(t.eps) : 0, mm = (dt, div) => v ? ' · ' + (v * dt / div * 1e3).toFixed(1) + ' mm' : '';
  const range = q.kind === 'linear' && q.maxStep > 0 ? 1 / q.maxStep : NaN;
  return '<dt>' + esc(tx('Auflösung (Fenster)', 'Resolution (window)')) + '</dt><dd data-no-i18n data-td="resolution">' + esc(tx('Sprung 10–90 % ', 'step 10–90 % ') + tdTime(r.rise1090) + ' · 20–80 % ' + tdTime(r.rise2080) +
      tx(' · Impuls 50 % ', ' · impulse 50 % ') + tdTime(r.width50) + tx(' · Überschwingen ', ' · overshoot ') + (r.overshoot * 100).toFixed(1) + ' %' +
      (v ? tx(' · kleinster sichtbarer Abschnitt (Reflexion) ≈ ', ' · shortest visible section (reflection) ≈ ') + (v * r.rise1090 / 2 * 1e3).toFixed(1) + ' mm' : '')) + '</dd>' +
    (Number.isFinite(range) ? '<dt>' + esc(tx('Messbereich', 'Range')) + '</dt><dd data-no-i18n data-td="range">' + esc(tx('ohne Aliasing 1/Δf = ', 'alias-free 1/Δf = ') + tdTime(range) + mm(range, 1) +
      tx(' (Transmission) · Reflexion bis ', ' (transmission) · reflection up to ') + tdTime(range) + mm(range, 2) + tx(' Entfernung', ' distance')) + '</dd>' : '');
}
function renderTime() {
  const box = $('time-panel');
  if (!box || state.tab !== 'time') return;
  state.time ??= tdBlank();
  const t = state.time, modes = tdModes();
  if (!state.network) { box.innerHTML = '<p class="inline-notice">Das Netzwerk wird berechnet …</p>'; return; }
  let c, failure = '';
  try { c = tdCompute(); } catch (error) { failure = error.message; }
  if (!c && !failure) { box.innerHTML = ''; return; }
  if (!c) c = { src: tdSource(), failed: true };
  const refl = t.row === t.col;
  if (t.mode === 'tdr' && !refl) t.mode = 'step';
  const opt = (list, value) => list.map(([v, l]) => '<option value="' + esc(v) + '"' + (String(v) === String(value) ? ' selected' : '') + '>' + esc(l) + '</option>').join('');
  const modeOpts = modes.map(m => [m.key, m.key]);
  const q = c.sampling || TD.sampling(state.dataset.freq), notes = c.failed ? [] : tdQuality(c);
  let html = '<section class="config-card"><div class="config-head"><h2>Zeitbereich</h2><p>Aus den Frequenzdaten: Interpolation auf ein gleichmäßiges Raster, Gleichanteil aus dem tiefsten Punkt extrapoliert, Fenster, inverse FFT. Die Quelle ist ein idealer Sprung, auf Wunsch mit Gauß-Flanke. Kurven der aktuellen Portbasis (' + (state.basis === 'mm' ? 'Mixed Mode' : 'Single Ended') + ').</p></div><div class="config-content"><form id="td-form"><div class="preset-row">' +
    '<label class="control"><span>Antwort (Zeile)</span><select name="row" data-no-i18n>' + opt(modeOpts, t.row) + '</select></label>' +
    '<label class="control"><span>Anregung (Spalte)</span><select name="col" data-no-i18n>' + opt(modeOpts, t.col) + '</select></label>' +
    '<label class="control"><span>Darstellung</span><select name="mode">' + opt([['step', 'Sprungantwort'], ['impulse', 'Impulsantwort'], ...(refl ? [['tdr', 'TDR · Impedanz']] : []), ...hooks('time-modes').flatMap(fn => fn(refl) || [])], t.mode) + '</select></label>' +
    '<label class="control"><span>Fenster</span><select name="window">' + opt([['hann', 'Hann'], ['kaiser', 'Kaiser (β)'], ['rect', 'Rechteck (ohne)'], ...hooks('time-windows').flatMap(fn => fn() || [])], t.window) + '</select></label>' +
    (t.window === 'kaiser' ? '<label class="control narrow td-beta" title="' + esc(tx('Kaiser-β: 0 = kein Fenster (steilste Flanke, ≈ 8 % Überschwingen), 6 = normal, 13 = maximal (kein Überschwingen, flachste Flanke)', 'Kaiser β: 0 = no window (steepest edge, ≈ 8 % overshoot), 6 = normal, 13 = maximum (no overshoot, slowest edge)')) + '"><span>Kaiser β</span><input class="field-input mono" name="beta" type="number" min="0" max="13" step="any" value="' + (Number.isFinite(t.beta) ? t.beta : 6) + '"></label>' : '') +
    '<label class="control narrow"><span>Flanke 10–90 % [ps]</span><input class="field-input mono" name="rise" inputmode="decimal" value="' + (t.rise ? +(t.rise * 1e12).toPrecision(6) : '') + '" placeholder="keine"></label>' +
    '<label class="control narrow"><span>Zeit bis [ns]</span><input class="field-input mono" name="tmax" inputmode="decimal" value="' + (t.tmax ? +(t.tmax * 1e9).toPrecision(6) : '') + '" placeholder="auto"></label>' +
    '<label class="control narrow"><span>Achse</span><select name="axis">' + opt([['time', 'Zeit'], ['length', 'Länge (εeff / VF)']], t.axis) + '</select></label>' +
    '<label class="control narrow"><span>εeff</span><input class="field-input mono" name="eps" inputmode="decimal" value="' + (t.eps || '') + '" placeholder="z. B. 3,2"></label>' +
    '<label class="control narrow" title="' + esc(tx('Verkürzungsfaktor VF = v/c = 1/√εeff, aus dem Kabeldatenblatt (z. B. 0,66 für PE, 0,83 für Schaum-PE). Setzt εeff und schaltet die Längenachse ein.', 'Velocity factor VF = v/c = 1/√εeff, from the cable datasheet (e.g. 0.66 for PE, 0.83 for foam PE). Sets εeff and switches on the length axis.')) + '"><span>' + esc(tx('Verkürzungsfaktor', 'Velocity factor')) + '</span><input class="field-input mono" name="vf" inputmode="decimal" value="' + (t.eps ? +(1 / Math.sqrt(t.eps)).toPrecision(4) : '') + '" placeholder="' + esc(tx('z. B. 0,66', 'e.g. 0.66')) + '"></label>' +
    '<label class="control narrow"><span>Marker 1 [ns]</span><input class="field-input mono" name="m1" inputmode="decimal" value="' + (t.m1 ? +(t.m1 * 1e9).toPrecision(6) : '') + '" placeholder="aus"></label>' +
    '<label class="control narrow"><span>Marker 2 [ns]</span><input class="field-input mono" name="m2" inputmode="decimal" value="' + (t.m2 ? +(t.m2 * 1e9).toPrecision(6) : '') + '" placeholder="aus"></label>' +
    (t.mode === 'tdr' ? '<label class="control narrow"><span>Toleranz Z [Ω]</span><input class="field-input mono" name="zNom" inputmode="decimal" value="' + (t.zNom || '') + '" placeholder="aus"></label>' +
      '<label class="control narrow"><span>± [%]</span><input class="field-input mono" name="zTol" inputmode="decimal" value="' + (t.zTol || '') + '"></label>' : '') +
    hooks('time-controls').map(fn => fn(t, { refl, opt }) || '').join('') +
    '<button class="button primary" type="submit">Anwenden</button></div></form>' + slot('time-eps') +
    (c.failed ? '<p class="inline-notice">' + esc(failure) + '</p></div></section>' : '<dl class="cn-facts"><dt>Kurve</dt><dd data-no-i18n>' + esc(c.src.label) + '</dd><dt>Abtastung</dt><dd data-no-i18n>' + esc(tx({ linear: 'linear', log: 'logarithmisch', other: 'ungleichmäßig' }[q.kind], { linear: 'linear', log: 'logarithmic', other: 'non-uniform' }[q.kind]) + ' · ' + q.points + tx(' Punkte · ', ' points · ') + hz(q.fmin) + ' … ' + hz(q.fmax)) + '</dd>' +
    '<dt>Zeitschritt</dt><dd data-no-i18n>' + esc(tdTime(c.resp.dt) + tx(' (Auflösung ≈ 1/(2·fmax) = ', ' (resolution ≈ 1/(2·fmax) = ') + tdTime(1 / (2 * q.fmax)) + ')') + '</dd><dt>Zeitfenster</dt><dd data-no-i18n>' + esc(tdTime(c.resp.span) + tx(' (periodisch, 1/Δf)', ' (periodic, 1/Δf)')) + '</dd>' +
    resolutionFacts(c, q, t, refl) +
    (t.eps >= 1 ? '<dt>' + esc(tx('Ausbreitung', 'Propagation')) + '</dt><dd data-no-i18n>' + esc('v = ' + (C0 / Math.sqrt(t.eps) / 1e6).toFixed(1) + ' mm/ns · VF ' + (1 / Math.sqrt(t.eps)).toFixed(3) + ' · εeff ' + +t.eps.toPrecision(4) +
      (!refl && Number.isFinite(c.edge.t50) ? tx(' · Länge aus der Laufzeit ≈ ', ' · length from the delay ≈ ') + (C0 * c.edge.t50 / Math.sqrt(t.eps) * 1e3).toFixed(1) + ' mm' : '')) + '</dd>' : '') +
    (refl ? '' : '<dt>Laufzeit (50 %)</dt><dd data-no-i18n>' + esc((Number.isFinite(c.edge.t50) ? tdTime(c.edge.t50) : '–') + tx(' · Anstieg 10–90 % ', ' · rise 10–90 % ') + (Number.isFinite(c.edge.rise) ? tdTime(c.edge.rise) : '–') + tx(' · Endwert ', ' · final value ') + c.edge.final.toFixed(4)) + '</dd>') + '</dl>' +
    (notes.length ? '<ul class="cn-issues">' + notes.map(x => '<li class="is-warn">' + esc(x) + '</li>').join('') + '</ul>' : '') + '</div></section>');
  if (c.failed) { insertHtml(box, html); return; }
  // chart: main curve plus overlays (other curves and other files), per-curve shift and mirror, length axis, markers, sections
  const r = c.resp, half = r.step.length >> 1;
  let end = t.tmax || 0;
  if (!end) { let peak = 0; for (let k = 0; k < half; k++) peak = Math.max(peak, Math.abs(r.h[k])); let last = 0; for (let k = 0; k < half; k++) if (Math.abs(r.h[k]) > 2e-3 * peak) last = k; end = Math.max(r.t0 + (last + 1) * r.dt, 10 * r.dt) * 1.15; }
  const scaleT = end > 2e-6 ? 1e6 : end > 2e-9 ? 1e9 : 1e12, unitT = { 1e6: 'µs', 1e9: 'ns', 1e12: 'ps' }[scaleT];
  const lengthAxis = t.axis === 'length' && t.eps >= 1;
  const begin = Math.max(r.t0, -0.15 * end);
  const pending = [], skipped = [];
  const curves = [{ key: 'main', src: { ...c.src, spec: mainSpec() }, resp: r, color: '#c4622d' }];
  (t.extra || []).forEach((spec, k) => {
    let o;
    try { o = tdOverlay(spec); } catch (error) { skipped.push(overlayLabel(spec) + ': ' + error.message); return; }
    if (!o) return;
    if (o.pending) { pending.push(o.label || spec); return; }
    if (o.error) { skipped.push((o.label || spec) + ': ' + tx(o.error === 'mode' ? 'diese Mode fehlt in der Datei' : o.error === 'missing' ? 'Datei nicht mehr in der Sitzung' : 'Datei lässt sich nicht rechnen', o.error === 'mode' ? 'this mode is missing in the file' : o.error === 'missing' ? 'file no longer in the session' : 'file cannot be computed')); return; }
    curves.push({ key: spec, ...o, color: OVERLAY_COLORS[k % OVERLAY_COLORS.length] });
  });
  const factor = src => (isReflection(src) ? 2 : 1) * Math.sqrt(t.eps || 1);
  const lenScale = lengthAxis ? (C0 * end / Math.sqrt(t.eps) > 2 ? 1 : 1e3) : 1, unitX = lengthAxis ? (lenScale === 1 ? 'm' : 'mm') : unitT;
  const toX = (time, src) => lengthAxis ? C0 * time / factor(src) * lenScale : time * scaleT;
  const fromX = (x, src) => lengthAxis ? x / lenScale * factor(src) / C0 : x / scaleT;
  // mirror point: the user's value, else the round trip of the matching transmission, else the end of the window
  const series = [];
  for (const cv of curves) {
    if (t.mode === 'tdr' && !isReflection(cv.src)) { skipped.push(cv.src.label + tx(': TDR nur für Reflexionen', ': TDR only for reflections')); continue; }
    const tr = trOf(cv.key), rr = cv.resp, hh = rr.step.length >> 1, z = t.mode === 'tdr' ? TD.impedance(rr.step, cv.src.ref) : null;
    let mirrorAt = 0;
    if (tr.mirror) {
      mirrorAt = t.mirrorT || roundTrip(thruFor(cv.key));
      if (!Number.isFinite(mirrorAt) || !mirrorAt) mirrorAt = end;
    }
    const xs = [], ys = [], ts = [], zs = [];
    for (let k = Math.max(0, Math.floor((begin - rr.t0) / rr.dt)); k < hh && rr.t0 + k * rr.dt <= Math.max(end, mirrorAt) * 1.02; k++) {
      const time = rr.t0 + k * rr.dt, shown = (tr.mirror ? mirrorAt - time : time) + tr.dt;
      if (tr.mirror && (shown < begin || shown > end)) continue;
      const y = t.mode === 'tdr' ? (Number.isFinite(z[k]) ? Math.min(z[k], 1e4) : NaN) : t.mode === 'impulse' ? rr.h[k] / rr.dt / scaleT : rr.env ? rr.env[k] : rr.step[k];
      xs.push(toX(shown, cv.src)); ys.push(y); ts.push(shown); zs.push(y);
    }
    if (tr.mirror) { xs.reverse(); ys.reverse(); ts.reverse(); zs.reverse(); }
    const kind = { step: tx('Sprung ', 'Step '), impulse: tx('Impuls ', 'Impulse '), tdr: 'TDR ', bandpass: tx('Bandpass ', 'Band pass ') }[t.mode] || '';
    const extra = (tr.mirror ? tx(' · gespiegelt', ' · mirrored') : '') + (tr.dt ? ' · ' + (tr.dt > 0 ? '+' : '') + tdTime(tr.dt) : '');
    series.push({ name: kind + cv.src.label + (cv.src.ref && t.mode === 'tdr' ? ' · Z₀ ' + cv.src.ref + ' Ω' : '') + extra, color: cv.color, x: xs, y: ys, hidden: tr.hidden, cv, ts, zs, key: cv.key, mirrorAt });
  }
  const yLabel = t.mode === 'tdr' ? 'Ω' : t.mode === 'impulse' ? '1/' + unitT : t.mode === 'bandpass' ? '|h| (lin)' : 'V/V';
  // tolerance band (TDR only): nominal ± x %, intervals of the main curve outside the band (from t = 0 on)
  let hlines = [], bandNote = '', tolLegend = [];
  const main = series.find(s => s.key === 'main');
  if (t.mode === 'tdr' && t.zNom > 0 && main) {
    const lo = t.zNom * (1 - t.zTol / 100), hi = t.zNom * (1 + t.zTol / 100), out = [];
    hlines = [{ y: hi, color: '#b8621b', dash: true }, { y: lo, color: '#b8621b', dash: true }];
    tolLegend = [{ name: tx('Toleranz ', 'Tolerance ') + t.zNom + ' Ω ± ' + t.zTol + ' %', color: '#b8621b', dash: true, x: [], y: [], noAuto: true }];
    let run = null;
    main.x.forEach((x, k) => {
      const y = main.y[k], bad = main.ts[k] >= 0 && Number.isFinite(y) && (y < lo || y > hi);
      if (bad && !run) run = [x, x, y, y]; else if (bad) { run[1] = x; run[2] = Math.min(run[2], y); run[3] = Math.max(run[3], y); }
      if (!bad && run) { out.push(run); run = null; }
    });
    if (run) out.push(run);
    const fmt = v => +v.toPrecision(4) + ' ' + unitX;
    bandNote = '<p class="note" data-td="band" data-out="' + out.length + '" data-no-i18n>' + esc(out.length ? tx('Außerhalb ' + t.zNom + ' Ω ± ' + t.zTol + ' % (' + main.cv.src.label + '): ', 'Outside ' + t.zNom + ' Ω ± ' + t.zTol + ' % (' + main.cv.src.label + '): ') +
      out.slice(0, 8).map(o => fmt(o[0]) + ' … ' + fmt(o[1]) + ' (' + +o[2].toPrecision(4) + '–' + +o[3].toPrecision(4) + ' Ω)').join(', ') + (out.length > 8 ? ' …' : '')
      : tx('Im gezeigten Bereich innerhalb ' + t.zNom + ' Ω ± ' + t.zTol + ' % (' + main.cv.src.label + ').', 'Within ' + t.zNom + ' Ω ± ' + t.zTol + ' % in the shown range (' + main.cv.src.label + ').')) + '</p>';
  }
  // impedance sections of the main curve (TDR): plateaus such as connector / line, drawn as bands, listed below
  const winRes = c.grid && t.mode !== 'bandpass' ? tdResolution(c.grid, t) : null, resolution = winRes ? winRes.rise1090 : Math.max(t.rise || 0, 1 / (2 * q.fmax));
  const segs = t.mode === 'tdr' && t.seg !== false && main && !main.hidden ? findSegments(main.ts, main.zs, winRes ? resolution / 2 : resolution, { from: 0, to: end }) : [];
  const bands = segs.map((s, i) => ({ x0: toX(s.t0, main.cv.src), x1: toX(s.t1, main.cv.src), label: +s.mean.toPrecision(3) + ' Ω', color: i % 2 ? '#2c6fb6' : '#2e7d4f' }));
  // markers (times of the main curve's axis) and their value table, read from the drawn curves
  const markers = [t.m1, t.m2].map((m, i) => ({ name: 'M' + (i + 1), time: m, on: !!m }));
  const fmtV = v => Number.isFinite(v) ? +v.toPrecision(5) + (t.mode === 'tdr' ? ' Ω' : '') : '–';
  const lengthText = (time, src) => t.eps >= 1 ? ' · ' + (C0 * Math.abs(time) / factor(src) * 1e3).toFixed(2) + ' mm' : '';
  const on = markers.filter(m => m.on), visible = series.filter(s => !s.hidden);
  const markerTable = on.length && visible.length ? '<div class="table-scroll"><table class="td-marker-table"><thead><tr><th>' + esc(tx('Kurve', 'Curve')) + '</th>' +
    on.map(m => '<th>' + esc(m.name + ' · ' + tdTime(m.time)) + '</th>').join('') + (on.length === 2 ? '<th>Δ M2 − M1</th>' : '') + '</tr></thead><tbody>' +
    visible.map(s => { const v = on.map(m => valueAt(s, toX(m.time, c.src))); return '<tr><td><i class="td-dot" style="--c:' + s.color + '"></i>' + esc(s.cv.src.label) + '</td>' + v.map(x => '<td class="num">' + esc(fmtV(x)) + '</td>').join('') + (v.length === 2 ? '<td class="num">' + esc(fmtV(v[1] - v[0])) + '</td>' : '') + '</tr>'; }).join('') +
    '</tbody></table></div>' + (on.length === 2 ? '<p class="note" data-no-i18n>' + esc('Δt = ' + tdTime(t.m2 - t.m1) + lengthText(t.m2 - t.m1, c.src) + (t.eps >= 1 ? ' (εeff = ' + t.eps + (isReflection(c.src) ? tx(', Hin- und Rückweg)', ', round trip)') : ')') : '')) + '</p>' : '') : '';
  // curve list: show/hide, shift, mirror, remove
  const curveRows = series.concat(curves.filter(cv => !series.some(s => s.key === cv.key)).map(cv => ({ key: cv.key, cv, color: cv.color, skippedRow: true }))).map(s => {
    const tr = trOf(s.key);
    return '<tr data-td-curve="' + esc(s.key) + '"><td><label class="check"><input type="checkbox" data-td-tr="hidden" ' + (tr.hidden ? '' : 'checked') + ' aria-label="' + esc(tx('anzeigen', 'show')) + '"><i class="td-dot" style="--c:' + s.color + '"></i></label></td>' +
      '<td data-no-i18n>' + esc(s.cv.src.label) + (s.cv.src.file ? ' <small class="td-file">' + esc(tx('andere Datei', 'other file')) + '</small>' : '') + '</td>' +
      '<td><input class="field-input mono td-dt" data-td-tr="dt" inputmode="decimal" value="' + (tr.dt ? +(tr.dt * 1e12).toPrecision(6) : '') + '" placeholder="0" aria-label="' + esc(tx('Verschiebung in ps', 'Shift in ps')) + '"></td>' +
      '<td>' + (isReflection(s.cv.src) ? '<label class="check"><input type="checkbox" data-td-tr="mirror" ' + (tr.mirror ? 'checked' : '') + '> ' + esc(tx('von der anderen Seite', 'from the other end')) + '</label>' + (tr.mirror && s.mirrorAt ? ' <small data-no-i18n>' + esc('T = ' + tdTime(s.mirrorAt)) + '</small>' : '') : '') + '</td>' +
      '</tr>';
  }).join('');
  const curveTable = '<div class="table-scroll"><table class="td-table td-curves"><thead><tr><th></th><th>' + esc(tx('Kurve', 'Curve')) + '</th><th>' + esc(tx('Verschiebung [ps]', 'Shift [ps]')) + '</th><th>' + esc(tx('Spiegeln', 'Mirror')) + '</th></tr></thead><tbody>' + curveRows + '</tbody></table></div>';
  // overlay pickers: another curve of this file, the same curve from another file
  const options = overlayOptions().filter(o => !(t.extra || []).includes(o[0]));
  const files = otherFiles(), here = mainSpec();
  const fileOpts = files.map(f => [fileSpec(f.name, state.basis, t.row + ':' + t.col), f.name + (f.failed ? tx(' (Fehler)', ' (error)') : '')]).filter(o => !(t.extra || []).includes(o[0]));
  const overlayForm = '<form id="td-overlay-form" class="config-form td-overlay"><div class="config-row">' +
    '<label class="control"><span>' + esc(tx('Weitere Kurve dieser Datei', 'Another curve of this file')) + '</span><select name="spec" data-no-i18n>' + opt(options, '') + '</select></label>' +
    '<button class="button" type="submit"' + (options.length ? '' : ' disabled') + '>' + esc(tx('Hinzufügen', 'Add')) + '</button>' +
    (t.extra?.length ? '<span class="td-overlays">' + t.extra.map(spec => '<button type="button" class="chip-button" data-action="td-overlay-remove" data-value="' + esc(spec) + '" title="' + esc(tx('entfernen', 'remove')) + '" data-no-i18n>' + esc(overlayLabel(spec)) + ' ×</button>').join('') + '</span>' : '') + '</div></form>' +
    '<form id="td-file-form" class="config-form td-overlay"><div class="config-row">' +
    '<label class="control"><span>' + esc(tx('Gleiche Kurve aus anderer Messung', 'Same curve from another measurement')) + '</span><select name="spec" data-no-i18n>' + opt(fileOpts, '') + '</select></label>' +
    '<button class="button" type="submit"' + (fileOpts.length ? '' : ' disabled') + '>' + esc(tx('Überlagern', 'Overlay')) + '</button>' +
    (files.length ? '' : '<span class="note">' + esc(tx('Weitere Messdateien öffnen, um sie hier zu vergleichen.', 'Open more measurement files to compare them here.')) + '</span>') + '</div></form>';
  // quick choice for TDR: every reflection of the current basis, and the other end mirrored
  const refls = modes.filter(m => tdCurve(state.basis + '|' + m.key + ':' + m.key)?.values);
  const opposite = refl ? oppositeOf(here) : null;
  const quick = '<div class="td-quick" role="group" aria-label="' + esc(tx('TDR-Schnellwahl', 'TDR quick choice')) + '"><span class="segment-label">' + esc(tx('TDR', 'TDR')) + '</span>' +
    refls.map(m => '<button type="button" class="chip-button" data-action="td-quick" data-value="' + esc(m.key) + '" aria-pressed="' + String(t.mode === 'tdr' && t.row === m.key && t.col === m.key) + '" data-no-i18n>' + esc(m.key + ' · ' + (m.ref ?? 50) + ' Ω') + '</button>').join('') +
    (opposite ? '<button type="button" class="chip-button" data-action="td-both" data-value="' + esc(opposite.spec) + '"' + ((t.extra || []).includes(opposite.spec) ? ' disabled' : '') + '>' + esc(tx('+ andere Seite gespiegelt', '+ other end mirrored')) + '</button>' : '') +
    (state.basis === 'se' && state.config.pairs.length ? '<span class="note">' + esc(tx('Differentiell: oben auf „Mixed Mode“ umschalten.', 'Differential: switch to "Mixed Mode" above.')) + '</span>' : '') +
    (!state.config.pairs.length && state.dataset.n >= 4 ? '<button type="button" class="chip-button" data-action="tab" data-value="ports">' + esc(tx('Paare für differentielles TDR anlegen', 'Define pairs for differential TDR')) + '</button>' : '') + '</div>';
  // axes form (the chart's zoom writes here too)
  const v = t.view?.key === viewKey(t, unitX) ? t.view : null, fv = x => v ? +x.toPrecision(5) : '';
  const axesForm = '<form id="td-axes-form" class="config-form td-axes"><div class="config-row">' +
    '<label class="control narrow"><span>X ' + esc(tx('von', 'from')) + ' [' + esc(unitX) + ']</span><input class="field-input mono" name="x0" inputmode="decimal" value="' + (v ? fv(v.x0) : '') + '" placeholder="auto"></label>' +
    '<label class="control narrow"><span>X ' + esc(tx('bis', 'to')) + '</span><input class="field-input mono" name="x1" inputmode="decimal" value="' + (v ? fv(v.x1) : '') + '" placeholder="auto"></label>' +
    '<label class="control narrow"><span>Y ' + esc(tx('von', 'from')) + ' [' + esc(yLabel) + ']</span><input class="field-input mono" name="y0" inputmode="decimal" value="' + (v ? fv(v.y0) : '') + '" placeholder="auto"></label>' +
    '<label class="control narrow"><span>Y ' + esc(tx('bis', 'to')) + '</span><input class="field-input mono" name="y1" inputmode="decimal" value="' + (v ? fv(v.y1) : '') + '" placeholder="auto"></label>' +
    '<button class="button" type="submit">' + esc(tx('Achsen setzen', 'Set axes')) + '</button><button class="button" type="button" data-action="td-auto">' + esc(tx('Automatisch', 'Automatic')) + '</button>' +
    (t.mode === 'tdr' ? '<label class="check td-seg-toggle"><input type="checkbox" data-td-seg ' + (t.seg !== false ? 'checked' : '') + '> ' + esc(tx('Abschnitte erkennen', 'Detect sections')) + '</label>' : '') +
    (series.some(s => trOf(s.key).mirror) ? '<label class="control narrow"><span>' + esc(tx('Spiegeln um [ns]', 'Mirror at [ns]')) + '</span><input class="field-input mono" name="mT" inputmode="decimal" value="' + (t.mirrorT ? +(t.mirrorT * 1e9).toPrecision(6) : '') + '" placeholder="auto"></label>' : '') +
    '<button class="button" type="button" data-action="td-csv">CSV</button></div></form>';
  // contributions of other modules to the chart (Pro: gate region and gated curve) and sections below it
  const hookCtx = { c, t, q, toX, fromX, begin, end, scaleT, unitX, main, series, opt, refl };
  for (const fn of hooks('time-chart')) { const extra = fn(hookCtx); if (extra?.series) series.push(...extra.series); if (extra?.bands) bands.push(...extra.bands); if (extra?.hlines) hlines.push(...extra.hlines); }
  // aliasing: beyond 1/Δf of the measurement the response repeats
  const aliasAt = q.kind === 'linear' && q.maxStep > 0 ? 1 / q.maxStep : Infinity;
  const aliasNote = end > aliasAt * 1.001 ? '<p class="inline-notice" role="note" data-td="alias" data-no-i18n>' + esc(tx('Der gezeigte Bereich (bis ' + tdTime(end) + ') reicht über den Messbereich 1/Δf = ' + tdTime(aliasAt) + ' hinaus: dort wiederholt sich die Antwort (Aliasing). Mehr Punkte oder kleinerer Span vergrößern den Bereich.', 'The shown range (up to ' + tdTime(end) + ') exceeds the range 1/Δf = ' + tdTime(aliasAt) + ': the response repeats there (aliasing). More points or a smaller span extend the range.')) + '</p>' : '';
  lastSeries = series; lastAxis = { unitX, yLabel, lengthAxis };
  chartSpec = { series: [...series.map(({ cv, ts, zs, ...s }) => s), ...tolLegend], bands, hlines, view: v, unitX, yLabel, lengthAxis, markers: markers.map(m => ({ name: m.name, x: m.on ? toX(m.time, c.src) : NaN })), fromX: x => fromX(x, c.src), viewKey: viewKey(t, unitX) };
  html += '<section class="config-card"><div class="config-head"><h2>Verlauf</h2><p>' + (t.mode === 'tdr' ? 'Impedanz Z = Z₀·(1+ρ)/(1−ρ) aus der Sprungantwort der Reflexion; Z₀ = Bezugsimpedanz der Mode. Ohne Flanke oder Fenster schwingt die Kurve an Sprüngen über (Gibbs).' : 'Sprung der Höhe 1 am Eingang ab t = 0; vor t = 0 liegt ein Achtel des Zeitfensters, damit ein bandbegrenzter Sprung nicht umklappt.') + '</p></div><div class="config-content">' +
    quick + overlayForm + (pending.length ? '<p class="inline-notice neutral" role="status" data-no-i18n>' + esc(tx('Wird gerechnet: ', 'Computing: ') + pending.join(', ')) + '</p>' : '') +
    (skipped.length ? '<p class="inline-notice" role="note" data-no-i18n>' + esc(skipped.join(' · ')) + '</p>' : '') +
    axesForm + aliasNote + '<div id="td-chart"></div>' +
    (lengthAxis ? '<p class="note" data-no-i18n>' + esc(tx('Längenachse mit εeff = ' + t.eps + ': Reflexionen über Hin- und Rückweg (÷ 2), Transmissionen einfach. Gilt nur, wenn εeff entlang der Strecke gleich ist.', 'Length axis with εeff = ' + t.eps + ': reflections over the round trip (÷ 2), transmissions one way. Valid only if εeff is the same along the path.')) + '</p>' : '') +
    bandNote + markerTable + curveTable +
    (t.mode === 'tdr' && t.seg !== false && main ? '<h3 class="td-sub">' + esc(tx('Impedanzabschnitte', 'Impedance sections')) + '</h3>' +
      segmentTable(segs, { fmtT: tdTime, len: t.eps >= 1 ? dt => C0 * dt / factor(main.cv.src) * 1e3 : null, zRef: t.zNom || main.cv.src.ref, label: main.cv.src.label, minDur: 2 * resolution }) +
      '<p class="note">' + esc(tx('Ruhige Abschnitte der Hauptkurve (Median über eine halbe Auflösung, Toleranz 4 % bzw. 1,5 Ω). Spätere Abschnitte sind durch Mehrfachreflexionen und Verluste verfälscht; ohne Peeling ist das eine Lesehilfe, keine Messung.', 'Steady sections of the main curve (median over half a resolution, tolerance 4 % or 1.5 Ω). Later sections are distorted by multiple reflections and loss; without peeling this is a reading aid, not a measurement.')) + '</p>' : '') +
    '</div></section>' + hooks('time-sections').map(fn => fn(hookCtx) || '').join('');
  // eye
  if (!refl) {
    const e = t.eye;
    html += '<section class="config-card"><div class="config-head"><h2>Augendiagramm</h2><p>NRZ mit ±Amplitude, periodisches PRBS-Muster, Signal als Überlagerung der Pulsantwort dieser Kurve (lineares, zeitinvariantes Netzwerk). Ohne Jitter, Rauschen, Entzerrung und ohne Maske: keine Normbewertung.</p></div><div class="config-content"><form id="eye-form"><div class="preset-row">' +
      '<label class="control narrow"><span>Bitrate [Gbit/s]</span><input class="field-input mono" name="rate" inputmode="decimal" value="' + +(t.rate / 1e9).toPrecision(6) + '"></label>' +
      '<label class="control narrow"><span>Amplitude ± [V]</span><input class="field-input mono" name="amp" inputmode="decimal" value="' + +t.amp.toPrecision(6) + '"></label>' +
      '<label class="control narrow"><span>Muster</span><select name="order">' + opt([[7, 'PRBS7'], [9, 'PRBS9'], [11, 'PRBS11']], t.order) + '</select></label>' +
      '<button class="button primary" type="submit">Auge berechnen</button></div></form>' +
      (q.fmax < 0.75 * t.rate ? '<p class="inline-notice">Die Messung endet bei ' + esc(hz(q.fmax)) + ', unter 1,5 × der Nyquist-Frequenz (' + esc(hz(t.rate / 2)) + '). Flanken und Auge hängen dann stark von Fenster und Flanke ab.</p>' : '') +
      (e ? '<img class="eye-img" src="' + e.img + '" alt="' + esc((lang() === 'en' ? 'Eye diagram ' : 'Augendiagramm ') + c.src.label) + '" width="760" height="340">' +
        '<dl class="cn-facts"><dt>Augenhöhe</dt><dd data-no-i18n>' + esc(e.height.toFixed(4) + tx(' V (innen, bester Abtastzeitpunkt, PRBS', ' V (inner, best sampling instant, PRBS') + e.order + ')') + '</dd><dt>Augenbreite</dt><dd data-no-i18n>' + esc(e.width.toFixed(2) + ' UI = ' + tdTime(e.width * e.ui)) + '</dd>' +
        '<dt>Schlechtester Fall</dt><dd data-no-i18n>' + esc(e.pda.toFixed(4) + tx(' V (Peak-Distortion: Hauptcursor ', ' V (peak distortion: main cursor ') + e.main.toFixed(4) + tx(' V, Summe |ISI| ', ' V, sum |ISI| ') + e.isi.toFixed(4) + ' V)') + '</dd><dt>Abtastzeitpunkt</dt><dd data-no-i18n>' + esc(tdTime(e.phase * e.ui / e.s) + tx(' gegenüber der Pulsmitte', ' relative to the pulse centre')) + '</dd></dl>' : '') + '</div></section>';
  }
  insertHtml(box, html);
  mountChart();
}
let chartSpec = null;
const viewKey = (t, unitX) => t.mode + '|' + t.axis + '|' + unitX;
// The interactive chart (analyse/xydiagramm.js): zoom and markers write back into the settings of the file.
function mountChart() {
  const host = $('td-chart'), spec = chartSpec, t = state.time;
  if (!host || !spec) return;
  const fmtX = x => +x.toPrecision(4) + ' ' + spec.unitX;
  mountXY(host, {
    id: 'td', series: spec.series, bands: spec.bands, hlines: spec.hlines, view: spec.view, markers: spec.markers, height: 360,
    xFmt: fmtX, yFmt: y => String(+y.toPrecision(4)), yLabel: spec.yLabel, xLabel: spec.lengthAxis ? tx('Länge', 'Length') + ' [' + spec.unitX + ']' : tx('Zeit', 'Time') + ' [' + spec.unitX + ']',
    label: tx('Zeitbereich', 'Time domain'),
    hint: tx('Mausrad: X zoomen (Umschalt: Y) · Ziehen: Ausschnitt · Umschalt+Ziehen: verschieben · Doppelklick: automatisch · Klick: Marker setzen, Marker ziehen', 'Wheel: zoom X (Shift: Y) · drag: zoom box · Shift+drag: pan · double click: automatic · click: place marker, drag markers'),
    onView: view => {
      t.view = view ? { ...view, key: spec.viewKey } : null;
      const form = $('td-axes-form');
      if (form) for (const k of ['x0', 'x1', 'y0', 'y1']) form.elements[k].value = view ? +view[k].toPrecision(5) : '';
      persistSettings();
    },
    onMarker: (i, x) => { t['m' + (i + 1)] = spec.fromX(x) || 1e-15; persistSettings(); renderTime(); },
  });
  const box = $('time-panel');
  box.querySelectorAll('[data-td-tr]').forEach(input => input.addEventListener('change', () => {
    const key = input.closest('[data-td-curve]')?.dataset.tdCurve, kind = input.dataset.tdTr;
    if (!key) return;
    const tr = { dt: 0, mirror: false, hidden: false, ...(t.tr?.[key] || {}) };
    if (kind === 'hidden') tr.hidden = !input.checked;
    else if (kind === 'mirror') tr.mirror = input.checked;
    else { const v = Number(String(input.value).replace(',', '.')); tr.dt = Number.isFinite(v) ? v * 1e-12 : 0; }
    t.tr = { ...(t.tr || {}), [key]: tr };
    persistSettings(); renderTime();
  }));
  box.querySelector('[data-td-seg]')?.addEventListener('change', event => { t.seg = event.target.checked; persistSettings(); renderTime(); });
}
// CSV of the drawn curves (shown range, after shift and mirror), one x column per curve.
function tdCsv() {
  if (!lastSeries.length) return;
  const cols = lastSeries.filter(s => !s.hidden), n = Math.max(...cols.map(s => s.x.length)), sep = ';';
  const head = cols.flatMap(s => ['"' + s.name.replace(/"/g, "'") + ' · x [' + lastAxis.unitX + ']"', '"' + s.name.replace(/"/g, "'") + ' · y [' + lastAxis.yLabel + ']"']).join(sep);
  const rows = [];
  for (let k = 0; k < n; k++) rows.push(cols.flatMap(s => k < s.x.length ? [s.x[k], s.y[k]].map(v => Number.isFinite(v) ? String(+v.toPrecision(9)) : '') : ['', '']).join(sep));
  saveBlob(new Blob(['\ufeff' + head + '\n' + rows.join('\n') + '\n'], { type: 'text/csv' }), (state.dataset.name || 'Zeitbereich').replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-') + ' Zeitbereich.csv');
}
// Eye picture: all 2-UI traces drawn with low alpha on a canvas (density), the decision phase as a line.
async function tdEye() {
  const t = state.time, c = tdCompute();
  if (!c) return;
  const ui = 1 / t.rate, opts = { ui, amp: t.amp, order: t.order, s: 32 };
  const viaWorker = computeWorker() ? await computeCall({ type: 'eye', step: c.resp.step, dt: c.resp.dt, opts }).catch(error => { if (error.fallback) return null; throw error; }) : null;
  const e = viaWorker || TD.eye(c.resp.step, c.resp.dt, opts);
  const W = 760, H = 340, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), lim = t.amp * 1.4, sx = x => 30 + x / (2 * e.s) * (W - 40), sy = v => H / 2 - v / lim * (H / 2 - 16);
  g.fillStyle = '#fbfaf7'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#e8e5dc'; g.lineWidth = 1;
  for (const v of [-t.amp, 0, t.amp]) { g.beginPath(); g.moveTo(30, sy(v)); g.lineTo(W - 10, sy(v)); g.stroke(); }
  for (const x of [0, e.s, 2 * e.s]) { g.beginPath(); g.moveTo(sx(x), 10); g.lineTo(sx(x), H - 10); g.stroke(); }
  g.strokeStyle = 'rgba(196,98,45,0.18)'; g.lineWidth = 1.2;
  const start = e.cursor - e.s;             // centre the eye: decision point of a bit in the middle of the 2-UI window
  for (let k = 0; k < e.L; k++) {
    g.beginPath();
    for (let x = 0; x <= 2 * e.s; x++) { const v = e.wave[(((k * e.s + start + x) % e.total) + e.total) % e.total]; x ? g.lineTo(sx(x), sy(v)) : g.moveTo(sx(x), sy(v)); }
    g.stroke();
  }
  g.strokeStyle = '#2b2a27'; g.setLineDash([4, 4]); const xd = sx(e.s + e.best.phase); g.beginPath(); g.moveTo(xd, 10); g.lineTo(xd, H - 10); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#6b6a64'; g.font = '11px monospace'; g.fillText('+' + t.amp + ' V', 2, sy(t.amp) - 3); g.fillText('−' + t.amp + ' V', 2, sy(-t.amp) + 12); g.fillText('0', 2, sy(0) - 3); g.fillText('2 UI', W - 40, H - 4);
  t.eye = { img: cv.toDataURL('image/png'), height: e.best.height, width: e.width, pda: e.pda, main: e.main, isi: e.isi, phase: e.best.phase, s: e.s, ui, order: t.order };
}
function tdApply(form) {
  const t = state.time, d = new FormData(form), num = v => { const x = Number(String(v || '').replace(',', '.')); return Number.isFinite(x) ? x : NaN; };
  t.row = String(d.get('row') || t.row); t.col = String(d.get('col') || t.col); t.mode = String(d.get('mode') || 'step'); t.window = String(d.get('window') || 'hann');
  const rise = num(d.get('rise')), tmax = num(d.get('tmax')), eps = num(d.get('eps')), m1 = num(d.get('m1')), m2 = num(d.get('m2')), zNom = num(d.get('zNom')), zTol = num(d.get('zTol'));
  if (d.has('zNom')) { t.zNom = zNom > 0 ? zNom : 0; t.zTol = zTol > 0 && zTol < 100 ? zTol : 10; }
  t.rise = rise > 0 ? rise * 1e-12 : 0; t.tmax = tmax > 0 ? tmax * 1e-9 : 0; t.cache = null; t.eye = null;
  if (d.has('beta')) { const b = num(d.get('beta')); t.beta = b >= 0 && b <= 13 ? b : 6; }
  for (const fn of hooks('time-apply')) fn(t, d);
  t.axis = d.get('axis') === 'length' ? 'length' : 'time';
  // εeff or velocity factor: the field that was changed wins; a new VF also switches on the length axis (cable length in mm)
  const vf = num(d.get('vf')), shownVf = t.eps ? +(1 / Math.sqrt(t.eps)).toPrecision(4) : NaN, epsChanged = (Number.isFinite(eps) ? eps : 0) !== (t.eps || 0);
  if (!epsChanged && Number.isFinite(vf) && vf !== shownVf && String(d.get('vf') || '').trim() !== '') {
    if (vf > 0.1 && vf <= 1) { t.eps = +(1 / (vf * vf)).toPrecision(6); t.axis = 'length'; }
    else toast(tx('Der Verkürzungsfaktor liegt zwischen 0,1 und 1.', 'The velocity factor lies between 0.1 and 1.'));
  } else if (!epsChanged && d.has('vf') && String(d.get('vf') || '').trim() === '' && t.eps) t.eps = 0;
  else t.eps = eps >= 1 && eps <= 100 ? eps : 0;
  t.m1 = Number.isFinite(m1) && m1 !== 0 ? m1 * 1e-9 : 0; t.m2 = Number.isFinite(m2) && m2 !== 0 ? m2 * 1e-9 : 0;
  if (t.axis === 'length' && !t.eps) toast(tx('Für die Längenachse εeff ≥ 1 oder einen Verkürzungsfaktor eintragen.', 'Enter εeff ≥ 1 or a velocity factor for the length axis.'));
  persistSettings(); renderTime();
}
function tdEyeApply(form) {
  const t = state.time, d = new FormData(form), num = v => Number(String(v || '').replace(',', '.'));
  const rate = num(d.get('rate')) * 1e9, amp = num(d.get('amp')), order = Number(d.get('order'));
  if (!(rate > 0) || !(amp > 0)) { toast('Bitrate und Amplitude müssen positiv sein.'); return; }
  t.rate = rate; t.amp = amp; t.order = [7, 9, 11].includes(order) ? order : 7;
  form.querySelector('button[type=submit]')?.setAttribute('aria-busy', 'true');
  tdEye().catch(error => toast(error.message)).finally(() => { persistSettings(); if (state.tab === 'time') renderTime(); });
}

function tdOverlayAdd(form) {
  const t = state.time, spec = String(new FormData(form).get('spec') || '');
  if (!spec || !parseSpec(spec)) return;
  t.extra = [...new Set([...(t.extra || []), spec])].slice(0, 8);
  persistSettings(); renderTime();
}
function tdAxes(form) {
  const t = state.time, d = new FormData(form), num = k => { const x = Number(String(d.get(k) || '').replace(',', '.')); return String(d.get(k) || '').trim() === '' ? NaN : x; };
  const v = { x0: num('x0'), x1: num('x1'), y0: num('y0'), y1: num('y1') };
  const cur = t.view?.key === chartSpec?.viewKey ? t.view : null;
  // empty fields keep the automatic value of that side
  const base = cur || autoView();
  for (const k of Object.keys(v)) if (!Number.isFinite(v[k])) v[k] = base ? base[k] : NaN;
  if (!(v.x1 > v.x0) || !(v.y1 > v.y0)) { toast(tx('Bereich: „bis“ muss größer als „von“ sein.', 'Range: "to" must be larger than "from".')); return; }
  t.view = { ...v, key: chartSpec?.viewKey };
  const mT = Number(String(d.get('mT') || '').replace(',', '.'));
  if (d.has('mT')) t.mirrorT = mT > 0 && mT < 1e6 ? mT * 1e-9 : 0;
  persistSettings(); renderTime();
}
function autoView() {
  if (!chartSpec) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of chartSpec.series) if (!s.hidden) s.x.forEach((x, i) => { const y = s.y[i]; if (Number.isFinite(x) && Number.isFinite(y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
  return Number.isFinite(x0) ? { x0, x1, y0, y1 } : null;
}

registerActions({
  'td-overlay-remove': spec => { const t = state.time; t.extra = (t.extra || []).filter(s => s !== spec); if (t.tr) delete t.tr[spec]; persistSettings(); renderTime(); },
  'td-quick': key => { const t = state.time; t.row = key; t.col = key; t.mode = 'tdr'; t.cache = null; t.eye = null; persistSettings(); renderTime(); },
  'td-both': spec => { const t = state.time; t.extra = [...new Set([...(t.extra || []), spec])].slice(0, 8); t.tr = { ...(t.tr || {}), [spec]: { dt: 0, hidden: false, ...(t.tr?.[spec] || {}), mirror: true } }; persistSettings(); renderTime(); },
  'td-auto': () => { state.time.view = null; persistSettings(); renderTime(); },
  'td-csv': tdCsv,
});

registerForms({
  'td-overlay-form': tdOverlayAdd,
  'td-file-form': tdOverlayAdd,
  'td-axes-form': tdAxes,
  'td-form': tdApply,
  'eye-form': tdEyeApply,
});

registerView({ id: 'time', title: 'Zeitbereich', panel: 'time-panel', basis: () => true, render: renderTime, context: 'Sprung- und Impulsantwort, TDR-Impedanz, Augendiagramm · aus den Frequenzdaten' });

// Settings of the time tab travel with the file; the computed eye stays out.
const loadTr = tr => {
  const out = {};
  if (tr && typeof tr === 'object') for (const [k, v] of Object.entries(tr).slice(0, 12)) if ((k === 'main' || parseSpec(k)) && v && typeof v === 'object')
    out[k] = { dt: Number.isFinite(v.dt) && Math.abs(v.dt) < 1e-3 ? v.dt : 0, mirror: !!v.mirror, hidden: !!v.hidden };
  return out;
};
const loadView = v => v && typeof v === 'object' && ['x0', 'x1', 'y0', 'y1'].every(k => Number.isFinite(v[k])) && v.x1 > v.x0 && v.y1 > v.y0 && typeof v.key === 'string' ? { x0: v.x0, x1: v.x1, y0: v.y0, y1: v.y1, key: v.key } : null;
registerFileState('time', {
  blank: tdBlank,
  save: t => ({ row: t.row, col: t.col, mode: t.mode, window: t.window, rise: t.rise, tmax: t.tmax, rate: t.rate, amp: t.amp, order: t.order, extra: t.extra || [], m1: t.m1 || 0, m2: t.m2 || 0, axis: t.axis || 'time', eps: t.eps || 0, zNom: t.zNom || 0, zTol: t.zTol || 10, tr: t.tr || {}, view: t.view || null, seg: t.seg !== false, mirrorT: t.mirrorT || 0, beta: Number.isFinite(t.beta) ? t.beta : 6, pro: t.pro || {} }),
  load: t => {
    if (typeof t !== 'object') return undefined;
    const num = (v, lo, hi, d) => Number.isFinite(v) && v >= lo && v <= hi ? v : d;
    return { ...tdBlank(), row: typeof t.row === 'string' ? t.row : '', col: typeof t.col === 'string' ? t.col : '', mode: ['step', 'impulse', 'tdr', 'bandpass'].includes(t.mode) ? t.mode : 'step',
      window: ['rect', 'hann', 'kaiser', 'hamming', 'bohman'].includes(t.window) ? t.window : 'hann', rise: num(t.rise, 0, 1e-6, 0), tmax: num(t.tmax, 0, 1, 0), rate: num(t.rate, 1e3, 1e12, 1e9), amp: num(t.amp, 1e-3, 100, 0.5), order: [7, 9, 11].includes(t.order) ? t.order : 7,
      extra: Array.isArray(t.extra) ? t.extra.filter(s => typeof s === 'string' && !!parseSpec(s)).slice(0, 8) : [], m1: num(t.m1, -1, 1, 0), m2: num(t.m2, -1, 1, 0),
      axis: t.axis === 'length' ? 'length' : 'time', eps: num(t.eps, 1, 100, 0), zNom: num(t.zNom, 0, 1e4, 0), zTol: num(t.zTol, 0.1, 99, 10),
      tr: loadTr(t.tr), view: loadView(t.view), seg: t.seg !== false, mirrorT: num(t.mirrorT, 0, 1, 0), beta: num(t.beta, 0, 13, 6),
      pro: hooks('time-load').length ? hooks('time-load').reduce((v, fn) => fn(v) || {}, t.pro) : {} };
  },
});
