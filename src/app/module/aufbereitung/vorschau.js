// module/aufbereitung/vorschau – kleine Vergleichsgrafik: Betrag in dB über der Frequenz, Messung grau, Ergebnis in Akzentfarbe.
// © 2026 Simon Mark · SIMONLATION. Alle Rechte vorbehalten.
import { hz } from '../../basis/format.js';

function drawCompare(canvas, freq, before, after, label) {
  const css = getComputedStyle(document.documentElement), v = name => css.getPropertyValue(name).trim();
  const ratio = window.devicePixelRatio || 1, W = Math.max(240, canvas.clientWidth || 600), H = Math.round(Math.min(260, Math.max(170, W * 0.38)));
  canvas.width = Math.round(W * ratio); canvas.height = Math.round(H * ratio); canvas.style.height = H + 'px';
  const g = canvas.getContext('2d'); g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, W, H);
  const m = freq.length, log = freq[0] > 0 && freq[m - 1] / freq[0] >= 50, X = f => log ? Math.log10(f) : f;
  const db = t => Float64Array.from(t.re, (r, p) => 20 * Math.log10(Math.max(Math.hypot(r, t.im[p]), 1e-15)));
  const a = db(before), b = db(after);
  let lo = Infinity, hi = -Infinity; for (let p = 0; p < m; p++) { lo = Math.min(lo, a[p], b[p]); hi = Math.max(hi, a[p], b[p]); }
  lo = Math.floor(lo / 10) * 10; hi = Math.ceil(hi / 10) * 10; if (hi - lo < 20) hi = lo + 20;
  const L = 44, R = 10, T = 18, B = 24, x0 = X(freq[0]), x1 = X(freq[m - 1]);
  const px = f => L + (X(f) - x0) / (x1 - x0 || 1) * (W - L - R), py = d => T + (hi - d) / (hi - lo) * (H - T - B);
  g.font = '11px ' + (v('--mono') || 'monospace'); g.fillStyle = v('--muted') || '#777'; g.strokeStyle = v('--line') || '#ccc'; g.lineWidth = 1;
  for (let d = lo; d <= hi; d += (hi - lo > 60 ? 20 : 10)) { const y = Math.round(py(d)) + 0.5; g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); g.fillText(d + ' dB', 2, y + 4); }
  g.fillText(hz(freq[0]), L, H - 6); const t1 = hz(freq[m - 1]); g.fillText(t1, W - R - g.measureText(t1).width, H - 6);
  g.fillStyle = v('--ink') || '#222'; g.fillText(label, L + 4, 12);
  const line = (y, color, width) => { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); for (let p = 0; p < m; p++) { const xx = px(freq[p]), yy = py(y[p]); p ? g.lineTo(xx, yy) : g.moveTo(xx, yy); } g.stroke(); };
  line(a, v('--muted') || '#999', 1); line(b, v('--accent') || '#BB5031', 1.6);
}

export { drawCompare };
