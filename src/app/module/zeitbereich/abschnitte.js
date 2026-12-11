// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// module/zeitbereich/abschnitte – Impedanzabschnitte einer TDR-Kurve: Plateaus (z. B. Connector 92 Ω, Leitung 100 Ω) und die
// Sprünge dazwischen. Nur eine Lesehilfe: Mehrfachreflexionen und Verluste verfälschen spätere Abschnitte (kein Peeling).
import { esc } from '../../basis/dom.js';
import { tx } from '../../basis/sprache.js';

// t: Zeiten [s] (aufsteigend), z: Impedanz [Ω]; res: Zeitauflösung [s] (Flanke oder 1/(2·fmax)).
// Ergebnis: [{ t0, t1, mean, min, max, n }] – nur Abschnitte, die mindestens 1,5 Auflösungen lang und ruhig sind.
function findSegments(t, z, res, { from = 0, to = Infinity } = {}) {
  const idx = [];
  for (let k = 0; k < t.length; k++) if (t[k] >= from && t[k] <= to && Number.isFinite(z[k]) && z[k] > 0 && z[k] < 1e4) idx.push(k);
  if (idx.length < 8) return [];
  const dt = (t[idx.at(-1)] - t[idx[0]]) / Math.max(1, idx.length - 1);
  // moving median against ringing (window ≈ half a resolution)
  const half = Math.max(1, Math.round(0.25 * res / dt)), zs = idx.map((k, i) => {
    const w = []; for (let j = Math.max(0, i - half); j <= Math.min(idx.length - 1, i + half); j++) w.push(z[idx[j]]);
    w.sort((a, b) => a - b); return w[w.length >> 1];
  });
  const minLen = Math.max(4, Math.round(1.5 * res / dt));
  const tol = mean => Math.max(1.5, 0.04 * mean);
  const raw = [];
  let start = 0, sum = zs[0], count = 1;
  for (let i = 1; i < zs.length; i++) {
    const mean = sum / count;
    if (Math.abs(zs[i] - mean) <= tol(mean)) { sum += zs[i]; count++; continue; }
    raw.push([start, i - 1]); start = i; sum = zs[i]; count = 1;
  }
  raw.push([start, zs.length - 1]);
  const stats = ([a, b]) => { let s = 0, lo = Infinity, hi = -Infinity; for (let i = a; i <= b; i++) { s += zs[i]; lo = Math.min(lo, zs[i]); hi = Math.max(hi, zs[i]); } return { a, b, mean: s / (b - a + 1), min: lo, max: hi, n: b - a + 1 }; };
  let segs = raw.filter(([a, b]) => b - a + 1 >= minLen).map(stats);
  // neighbours with the same level (a short glitch between them) become one section
  const merged = [];
  for (const s of segs) {
    const last = merged.at(-1);
    if (last && Math.abs(last.mean - s.mean) <= tol((last.mean + s.mean) / 2) && s.a - last.b < minLen) merged.push({ ...stats([merged.pop().a, s.b]) });
    else merged.push(s);
  }
  segs = merged;
  return segs.map(s => ({ t0: t[idx[s.a]], t1: t[idx[s.b]], mean: s.mean, min: s.min, max: s.max, n: s.n }));
}

// Table of sections and the steps between them. fmtT(seconds) → text; len(seconds) → mm or null; zRef: nominal impedance.
function segmentTable(segs, { fmtT, len, zRef, label, minDur = 0 }) {
  if (!segs.length) return '<p class="note" data-td="segments" data-count="0">' + esc(tx('Keine ruhigen Abschnitte gefunden. Eine kürzere Flanke, ein anderes Fenster oder ein engerer Zeitbereich helfen.', 'No steady sections found. A shorter edge, another window or a narrower time range help.')) + '</p>';
  const num = v => +v.toPrecision(4);
  const rows = segs.map((s, i) => {
    const l = len ? len(s.t1 - s.t0) : null, pos = len ? len(s.t0) : null, dev = zRef > 0 ? (s.mean - zRef) / zRef * 100 : null;
    const step = i ? s.mean - segs[i - 1].mean : null, short = minDur > 0 && s.t1 - s.t0 < minDur;
    return '<tr><td>' + (i + 1) + '</td><td class="num">' + esc(fmtT(s.t0)) + (pos !== null ? '<br><small>' + esc(num(pos) + ' mm') + '</small>' : '') + '</td><td class="num">' + esc(fmtT(s.t1)) + '</td>' +
      '<td class="num">' + esc(fmtT(s.t1 - s.t0)) + (l !== null ? '<br><small>' + esc(num(l) + ' mm') + '</small>' : '') + '</td>' +
      '<td class="num' + (short ? ' is-short' : '') + '"' + (short ? ' title="' + esc(tx('Kürzer als zwei Anstiegszeiten: die wahre Impedanz wird nicht erreicht, der Wert ist zu nah an den Nachbarn.', 'Shorter than two rise times: the true impedance is not reached, the value is pulled towards the neighbours.')) + '"' : '') + '><b>' + esc(num(s.mean) + ' Ω') + '</b>' + (short ? '<br><small>' + esc(tx('unter der Auflösung', 'below resolution')) + '</small>' : '') + '</td><td class="num">' + esc(num(s.min) + ' … ' + num(s.max)) + '</td>' +
      '<td class="num' + (dev !== null && Math.abs(dev) > 10 ? ' is-warn' : '') + '">' + (dev !== null ? esc((dev >= 0 ? '+' : '') + dev.toFixed(1) + ' %') : '–') + '</td>' +
      '<td class="num">' + (step !== null ? esc((step >= 0 ? '+' : '') + num(step) + ' Ω') : '–') + '</td></tr>';
  }).join('');
  const shortCount = minDur > 0 ? segs.filter(x => x.t1 - x.t0 < minDur).length : 0;
  return '<div class="table-scroll"><table class="td-table td-segments" data-short="' + shortCount + '" data-td="segments" data-count="' + segs.length + '"><caption>' + esc(label) + '</caption><thead><tr><th>#</th><th>' +
    esc(tx('von', 'from')) + '</th><th>' + esc(tx('bis', 'to')) + '</th><th>' + esc(tx('Dauer', 'Duration')) + '</th><th>Z</th><th>min … max</th><th>' +
    esc(zRef > 0 ? tx('Abw. zu ', 'Dev. from ') + num(zRef) + ' Ω' : tx('Abw.', 'Dev.')) + '</th><th>' + esc(tx('Sprung', 'Step')) + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
}

export { findSegments, segmentTable };
