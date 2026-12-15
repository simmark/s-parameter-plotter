// module/signatur/welle – Wave-Signature: eine Messung als Wellenform über der Frequenz.
// Die Höhe ist der Betrag (dB zwischen Boden und 0 dB), die Farbe die Phase. Ansichten: Stereo, Spuren, Matrix, Impedanz.
import { hz } from '../../basis/format.js';

const LZ0 = -1, LZ1 = 5; // Impedanz: 0,1 Ω … 100 kΩ, logarithmisch
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---- Farben (OKLCH, wie im Kern) ----
function oklabRgb(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b, m_ = L - 0.1055613458 * a - 0.0638541728 * b, s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  return lin.map(x => { x = clamp(x, 0, 1); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)); });
}
const lch = (L, C, h) => [L, C * Math.cos(h * Math.PI / 180), C * Math.sin(h * Math.PI / 180)];
function makeLuts(dark) {
  const L = dark ? 0.76 : 0.60, phase = [];
  for (let k = 0; k < 360; k++) phase.push(oklabRgb(...lch(L, 0.135, 38 + k)));
  const cap = lch(L, 0.13, 250), mid = lch(L, 0.02, 95), ind = lch(L, 0.15, 38), z = [];
  for (let d = -90; d <= 90; d++) {
    const u = d / 90, to = u >= 0 ? ind : cap, t = Math.abs(u);
    z.push(oklabRgb(mid[0] + (to[0] - mid[0]) * t, mid[1] + (to[1] - mid[1]) * t, mid[2] + (to[2] - mid[2]) * t));
  }
  return { phase, z, none: oklabRgb(...lch(L, 0.12, 305)) };
}
const rgbCss = c => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
function hexRgb(text, fallback) {
  const m = /^#([0-9a-f]{6})$/i.exec(text.trim());
  return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : fallback;
}
function palette() {
  const css = getComputedStyle(document.documentElement), v = name => css.getPropertyValue(name).trim();
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return { dark, ink: v('--ink') || '#24302E', muted: v('--muted') || '#56645E', line: v('--line') || '#D6DACF', accent: v('--accent') || '#BB5031',
    surface: hexRgb(v('--surface'), dark ? [27, 27, 27] : [255, 254, 250]), accentRgb: hexRgb(v('--accent'), [187, 80, 49]), luts: makeLuts(dark) };
}

// ---- Abtastung: je Bildspalte ein interpolierter Wert über log10 f ----
function sample(set, name, W, lf0, lf1) {
  const c = set.channel(name), lf = set.lf, n = lf.length, out = { re: new Float64Array(W), im: new Float64Array(W), ok: new Uint8Array(W) };
  if (!c) return out;
  let k = 0;
  for (let x = 0; x < W; x++) {
    const l = lf0 + (lf1 - lf0) * (x + 0.5) / W;
    if (l < lf[0] || l > lf[n - 1]) continue;
    while (k < n - 2 && lf[k + 1] < l) k++;
    const t = (l - lf[k]) / (lf[k + 1] - lf[k]);
    out.re[x] = c.re[k] * (1 - t) + c.re[k + 1] * t; out.im[x] = c.im[k] * (1 - t) + c.im[k + 1] * t; out.ok[x] = 1;
  }
  return out;
}
const ampS = (mag, floor) => clamp((20 * Math.log10(Math.max(mag, 1e-12)) - floor) / -floor, 0, 1);
const ampZ = mag => clamp((Math.log10(Math.max(mag, 1e-9)) - LZ0) / (LZ1 - LZ0), 0, 1);
const phaseColor = (P, ph) => P.luts.phase[((Math.round(ph * 180 / Math.PI) % 360) + 360) % 360];
const zColor = (P, ph) => { const d = ph * 180 / Math.PI; return d > 90 || d < -90 ? P.luts.none : P.luts.z[Math.round(d) + 90]; };

// Eine Spur zeichnen. g: { x0, cy, half, mode: 'up' | 'down' | 'mirror', kind: 'S' | 'Z' }  (Pixel des Bildes)
function drawTrace(ctx, s, g, P, D, opt) {
  const W = s.re.length, env = new Float32Array(W), isZ = g.kind === 'Z';
  for (let x = 0; x < W; x++) {
    if (!s.ok[x]) { env[x] = NaN; continue; }
    const mag = Math.hypot(s.re[x], s.im[x]), ph = Math.atan2(s.im[x], s.re[x]), h = Math.round((isZ ? ampZ(mag) : ampS(mag, opt.floor)) * g.half);
    const col = isZ ? zColor(P, ph) : opt.cmode === 'phase' ? phaseColor(P, ph) : P.accentRgb;
    ctx.fillStyle = rgbCss(col);
    if (g.mode === 'mirror') { ctx.fillRect(g.x0 + x, g.cy - h, 1, 2 * h + 1); env[x] = -h; }
    else if (g.mode === 'down') { ctx.fillRect(g.x0 + x, g.cy + 1, 1, h); env[x] = h; }
    else { ctx.fillRect(g.x0 + x, g.cy - h, 1, h); env[x] = -h; }
  }
  ctx.strokeStyle = P.ink; ctx.globalAlpha = 0.8; ctx.lineWidth = D; ctx.beginPath();
  let pen = false;
  for (let x = 0; x < W; x++) {
    if (isNaN(env[x])) { pen = false; continue; }
    const y = g.cy + env[x] + 0.5 * D;
    if (!pen) { ctx.moveTo(g.x0 + x, y); pen = true; } else ctx.lineTo(g.x0 + x, y);
  }
  ctx.stroke(); ctx.globalAlpha = 1;
}

function dashed(ctx, D, x0, y, w) {
  ctx.globalAlpha = 0.5; ctx.setLineDash([2 * D, 3 * D]); ctx.beginPath(); ctx.moveTo(x0, y + 0.5 * D); ctx.lineTo(x0 + w, y + 0.5 * D); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
}
function ticksS(ctx, P, D, x0, cy, half, both, step, floor, w) {
  ctx.fillStyle = P.muted; ctx.strokeStyle = P.line; ctx.textAlign = 'right'; ctx.lineWidth = D;
  for (let db = 0; db > floor + 1; db -= step) {
    const h = Math.round((db - floor) / -floor * half);
    for (const y of both ? [cy - h, cy + h] : [cy - h]) { dashed(ctx, D, x0, y, w); ctx.fillText((db === 0 ? '0' : '−' + -db) + ' dB', x0 - 6 * D, y); }
  }
}
function ticksZ(ctx, P, D, x0, cy, half, w) {
  ctx.fillStyle = P.muted; ctx.strokeStyle = P.line; ctx.textAlign = 'right'; ctx.lineWidth = D;
  for (const [e, text] of [[0, '1 Ω'], [2, '100 Ω'], [4, '10 kΩ']]) {
    const h = Math.round((e - LZ0) / (LZ1 - LZ0) * half);
    dashed(ctx, D, x0, cy - h, w); dashed(ctx, D, x0, cy + h, w); ctx.fillText(text, x0 - 6 * D, cy - h);
  }
}
const tick = f => (f >= 1e9 ? f / 1e9 + ' G' : f >= 1e6 ? f / 1e6 + ' M' : f >= 1e3 ? f / 1e3 + ' k' : f + ' ') + 'Hz';

function decadeGrid(ctx, P, D, x0, pw, top, bottom, lf0, lf1) {
  ctx.lineWidth = D; ctx.strokeStyle = P.line; ctx.globalAlpha = 0.7; ctx.beginPath();
  const d0 = Math.ceil(lf0 - 1e-9), d1 = Math.floor(lf1 + 1e-9);
  for (let d = d0; d <= d1; d++) { const x = x0 + Math.round((d - lf0) / (lf1 - lf0) * pw) + 0.5 * D; ctx.moveTo(x, top); ctx.lineTo(x, bottom); }
  ctx.stroke(); ctx.globalAlpha = 1; ctx.fillStyle = P.muted; ctx.textAlign = 'center';
  for (let d = d0; d <= d1; d++) ctx.fillText(tick(10 ** d), x0 + Math.round((d - lf0) / (lf1 - lf0) * pw), bottom + 14 * D);
}

const paramShort = name => name.slice(1);
// plan: { view: 'stereo' | 'spuren' | 'matrix' | 'z', set, tracks, top, bot, floor, cmode }
// Zeichnet in canvas (und löscht overlay). Gibt die Geometrie für die Zeigeranzeige zurück.
function drawWave(canvas, overlay, plan) {
  const wrap = canvas.parentElement, CW = Math.floor(wrap.clientWidth);
  if (CW < 80) return null;
  const D = Math.max(1, Math.round(window.devicePixelRatio || 1)), P = palette(), { set } = plan, opt = { floor: plan.floor, cmode: plan.cmode };
  const Lm = CW < 560 ? 58 : 80, Rm = 16, PW = CW - Lm - Rm, T = plan.view === 'matrix' ? 22 : 8, AX = 28, view = plan.view;
  const names = view === 'stereo' ? [plan.top, plan.bot] : view === 'z' ? ['Zdm', 'Zcm'].filter(n => set.channel(n)) : plan.tracks.filter(n => set.channel(n));
  const N = set.N, mw = view === 'matrix' ? PW / N : 0, mh = view === 'matrix' ? clamp(Math.round(mw * 0.55), 44, 72) : 0;
  const rowH = view === 'stereo' ? clamp(Math.round(PW * 0.5), 300, 460) : view === 'matrix' ? mh : view === 'z' ? 124 : names.length > 7 ? 58 : 78;
  const rows = view === 'stereo' ? 1 : view === 'matrix' ? N : Math.max(names.length, 1), H = T + rows * rowH + AX;
  canvas.width = overlay.width = CW * D; canvas.height = overlay.height = H * D;
  canvas.style.height = overlay.style.height = H + 'px'; overlay.style.width = CW + 'px';
  const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height);
  const x0 = Math.round(Lm * D), pw = Math.round(PW * D), lf0 = set.lf[0], lf1 = set.lf[set.n - 1], bottom = (T + rows * rowH) * D;
  const font = px => px * D + 'px "IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace';
  ctx.font = font(10); ctx.textBaseline = 'middle';
  const geo = { CW, H, D, Lm, PW, T, rowH, lf0, lf1, view, names, set, mw, mh };
  if (view !== 'matrix') decadeGrid(ctx, P, D, x0, pw, T * D, bottom, lf0, lf1);
  if (view === 'matrix') {
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const idx = r * N + c, name = set.names[idx], tx = Math.round((Lm + c * mw + 2) * D), tw = Math.max(8, Math.round((mw - 4) * D)), ty = Math.round((T + r * mh) * D);
      ctx.strokeStyle = P.line; ctx.lineWidth = D; ctx.strokeRect(tx + 0.5 * D, ty + 2.5 * D, tw, Math.round(mh * D) - 4 * D);
      drawTrace(ctx, sample(set, name, tw, lf0, lf1), { x0: tx, cy: ty + Math.round(mh * D / 2), half: Math.round((mh / 2 - 5) * D), mode: 'mirror', kind: 'S' }, P, D, opt);
      if (r === c) { ctx.strokeStyle = P.accent; ctx.lineWidth = 2 * D; ctx.strokeRect(tx + D, ty + 3 * D, tw - 2 * D, Math.round(mh * D) - 6 * D); }
      ctx.fillStyle = P.ink; ctx.textAlign = 'left'; ctx.font = font(9); ctx.fillText(paramShort(name), tx + 5 * D, ty + 10 * D);
    }
    ctx.font = font(10); ctx.fillStyle = P.muted; ctx.textAlign = 'right';
    const lab = i => set.mm ? set.names[i * N + i].slice(1, 2) + set.names[i * N + i].slice(3, 4) : String(i + 1);
    for (let r = 0; r < N; r++) ctx.fillText(lab(r), (Lm - 6) * D, (T + r * mh + mh / 2) * D);
    ctx.textAlign = 'center';
    for (let c = 0; c < N; c++) ctx.fillText(lab(c), (Lm + c * mw + mw / 2) * D, (T - 9) * D);
    ctx.fillText(hz(10 ** lf0) + ' … ' + hz(10 ** lf1), (Lm + PW / 2) * D, bottom + 14 * D);
  } else if (view === 'stereo') {
    const cy = Math.round((T + rowH / 2) * D), half = Math.round((rowH / 2 - 6) * D);
    [plan.top, plan.bot].forEach((name, i) => set.channel(name) && drawTrace(ctx, sample(set, name, pw, lf0, lf1), { x0, cy, half, mode: i ? 'down' : 'up', kind: 'S' }, P, D, opt));
    ticksS(ctx, P, D, x0, cy, half, true, 20, plan.floor, pw);
    ctx.strokeStyle = P.ink; ctx.globalAlpha = 0.55; ctx.lineWidth = D; ctx.beginPath(); ctx.moveTo(x0, cy + 0.5 * D); ctx.lineTo(x0 + pw, cy + 0.5 * D); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = P.ink; ctx.textAlign = 'left'; ctx.font = font(11);
    ctx.fillText('▲ ' + plan.top, x0 + 8 * D, (T + 12) * D); ctx.fillText('▼ ' + plan.bot, x0 + 8 * D, (T + rowH - 12) * D);
  } else {
    if (!names.length) { ctx.fillStyle = P.muted; ctx.textAlign = 'left'; ctx.font = font(12); ctx.fillText(view === 'z' ? 'Keine Impedanz: dafür braucht es Mixed Mode mit zwei Paaren.' : 'Keine Spur gewählt.', x0 + 8 * D, (T + 20) * D); }
    names.forEach((name, i) => {
      const isZ = name[0] === 'Z', cy = Math.round((T + i * rowH + rowH / 2) * D), half = Math.round((rowH / 2 - 4) * D);
      drawTrace(ctx, sample(set, name, pw, lf0, lf1), { x0, cy, half, mode: 'mirror', kind: isZ ? 'Z' : 'S' }, P, D, opt);
      if (isZ) ticksZ(ctx, P, D, x0, cy, half, pw); else ticksS(ctx, P, D, x0, cy, half, false, rowH < 100 ? 40 : 20, plan.floor, pw);
      ctx.strokeStyle = P.ink; ctx.globalAlpha = 0.4; ctx.lineWidth = D; ctx.beginPath(); ctx.moveTo(x0, cy + 0.5 * D); ctx.lineTo(x0 + pw, cy + 0.5 * D); ctx.stroke(); ctx.globalAlpha = 1;
      if (i < names.length - 1) { ctx.strokeStyle = P.line; const y = Math.round((T + (i + 1) * rowH) * D) + 0.5 * D; ctx.beginPath(); ctx.moveTo(x0 - Lm * D * 0.9, y); ctx.lineTo(x0 + pw, y); ctx.stroke(); }
      ctx.fillStyle = P.ink; ctx.textAlign = 'left'; ctx.font = font(11); ctx.fillText(name, x0 + 8 * D, Math.round((T + i * rowH + 10) * D)); ctx.font = font(10);
    });
  }
  overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height);
  return geo;
}

// Zeigeranzeige: x in CSS-Pixeln relativ zum Canvas → Frequenzmarke im Overlay und Messwerte als Text
function pointer(overlay, geo, x) {
  const { Lm, PW, D, H, lf0, lf1, set, names, view } = geo, ctx = overlay.getContext('2d');
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  const area = view === 'matrix' ? PW / set.N : PW, left = Lm;
  if (view === 'matrix') return [];
  if (x < left || x > left + area) return [];
  const l = lf0 + (lf1 - lf0) * (x - left) / area, f = 10 ** l, n = set.lf.length;
  const P = palette();
  ctx.strokeStyle = P.ink; ctx.lineWidth = D; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.moveTo(Math.round(x * D) + 0.5 * D, 0); ctx.lineTo(Math.round(x * D) + 0.5 * D, H * D); ctx.stroke(); ctx.globalAlpha = 1;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (set.lf[m] <= l) lo = m; else hi = m; }
  const t = clamp((l - set.lf[lo]) / (set.lf[hi] - set.lf[lo]), 0, 1);
  return [{ name: 'f', text: hz(f) }, ...names.map(name => {
    const c = set.channel(name);
    if (!c) return { name, text: '–' };
    const re = c.re[lo] * (1 - t) + c.re[hi] * t, im = c.im[lo] * (1 - t) + c.im[hi] * t, mag = Math.hypot(re, im), ph = Math.atan2(im, re) * 180 / Math.PI;
    return { name, text: name[0] === 'Z' ? (mag >= 1e3 ? (mag / 1e3).toPrecision(3) + ' kΩ' : mag.toPrecision(3) + ' Ω') + ' · ' + ph.toFixed(0) + '°' : (20 * Math.log10(Math.max(mag, 1e-12))).toFixed(1) + ' dB · ' + ph.toFixed(0) + '°' };
  })];
}

export { drawWave, pointer, palette };
