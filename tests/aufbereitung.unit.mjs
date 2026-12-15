// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// Aufbereitung · Kern: Raster, Mixed Mode hin und zurück, Rauschschätzung, Glätten gegen bekannte Wahrheit, Reduktion mit Prüfung an allen
// Punkten, Kompaktformat mit Rückrechnung, Touchstone schreiben, Mitteln. Nur synthetische Daten.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = fs.readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
const src = html.match(/<script id="aufbereitung-core">([\s\S]*?)<\/script>/)[1];
const Prep = new Function(src + '\nreturn Prep;')();
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log((ok ? '  ok    ' : '  FAIL  ') + name + (detail ? ' · ' + detail : '')); };

let seed = 3;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
const TAU = 2 * Math.PI;
// Vierpol: zwei Leitungen 1→3, 2→4 (leicht ungleich → Modenumwandlung), kleine Reflexion und Übersprechen.
function truthAt(f) {
  const w = TAU * f, c = (a, ph) => [a * Math.cos(ph), a * Math.sin(ph)], S = Array.from({ length: 16 }, () => [0, 0]);
  const thru = c(0.92 * Math.exp(-f / 4e9), -w * 1.2e-9), thru2 = c(0.92 * Math.exp(-f / 4e9) * (1 + 1e-4 * Math.sqrt(f / 1e6)), -w * 1.2e-9 - 2e-4);
  const refl = c(0.03 + 0.05 * f / 1e9, -w * 0.4e-9 + 1), xt = c(3e-5 * (f / 1e6) ** 0.8, -w * 0.7e-9 + 2);
  const set = (i, j, v) => { S[i * 4 + j] = v; S[j * 4 + i] = v; };
  set(0, 2, thru); set(1, 3, thru2); set(0, 0, refl); set(1, 1, refl); set(2, 2, refl); set(3, 3, refl); set(0, 1, xt); set(2, 3, xt); set(0, 3, xt); set(1, 2, xt);
  const out = new Float64Array(32); S.forEach((v, e) => { out[2 * e] = v[0]; out[2 * e + 1] = v[1]; }); return out;
}
const m = 401, freq = Float64Array.from({ length: m }, (_, p) => 1e6 * 1000 ** (p / (m - 1)));
const truth = { name: 'T.s4p', n: 4, refs: [50, 50, 50, 50], freq, samples: Array.from(freq, truthAt) };
const sig = 10 ** (-80 / 20) / Math.SQRT2;
const noisy = { ...truth, samples: truth.samples.map(s => s.map(v => v + sig * gauss())) };

// Raster
check('Raster erkannt: log', Prep.gridOf(freq).kind === 'log');
check('Raster erkannt: lin', Prep.gridOf(Float64Array.from({ length: 11 }, (_, p) => 1e6 + p * 1e5)).kind === 'lin');
check('Raster erkannt: Liste', Prep.gridOf(Float64Array.from([1, 2, 4, 5, 9])).kind === 'list');
const gv = Prep.gridValues({ kind: 'log', f0: 1e6, f1: 1e9, count: m });
check('Rasterwerte stimmen mit dem Original überein', gv.every((v, p) => Math.abs(v - freq[p]) <= 1e-9 * freq[p]));

// Mixed Mode
const pairs = [[0, 1], [2, 3]], mm = Prep.toMixed(truth, pairs), back = Prep.fromMixed(mm.net, pairs);
let d = 0; back.samples.forEach((s, p) => s.forEach((v, e) => { d = Math.max(d, Math.abs(v - truth.samples[p][e])); }));
check('Mixed Mode hin und zurück ≤ 1e-14', d <= 1e-14, d.toExponential(2));
check('Modennamen d1 d2 c1 c2', mm.names.join(' ') === 'd1 d2 c1 c2');

// Rauschen
const nz = Prep.noise(freq, Prep.trace(noisy, 2, 0)), sm = [...nz.sigma].sort((a, b) => a - b)[m >> 1];
check('Rauschschätzung auf ±2 dB genau (wahr −80 dB)', Math.abs(Prep.dbOf(sm) + 80) <= 2, Prep.dbOf(sm).toFixed(1) + ' dB');
check('Laufzeit der Durchgangskurve erkannt (1,2 ns)', Math.abs(nz.tau - 1.2e-9) < 0.05e-9, (nz.tau * 1e9).toFixed(3) + ' ns');

// Glätten im Mixed Mode gegen die Wahrheit
const res = Prep.smooth(noisy, { pairs, targetDb: 30, maxN: 33 });
const T = Prep.toMixed(truth, pairs).net, N = Prep.toMixed(noisy, pairs).net, R = Prep.toMixed(res.net, pairs).net;
const band = (net, i, j, lo, hi) => { let e = 0, k = 0; for (let p = 0; p < m; p++) if (freq[p] >= lo && freq[p] < hi) { const a = 2 * (i * 4 + j); e += (net.samples[p][a] - T.samples[p][a]) ** 2 + (net.samples[p][a + 1] - T.samples[p][a + 1]) ** 2; k++; } return 10 * Math.log10(e / k); };
// Modenumwandlung Sc1d1 (Zeile c1 = 2, Spalte d1 = 0) ist bei tiefen Frequenzen nahe am Rauschen
const before = band(N, 2, 0, 1e6, 3e7), after = band(R, 2, 0, 1e6, 3e7);
check('Modenumwandlung nahe am Rauschen: Fehler gegen Wahrheit mindestens 6 dB kleiner', after <= before - 6, before.toFixed(1) + ' → ' + after.toFixed(1) + ' dB');
const strong = band(R, 0, 0, 1e6, 1e9) - band(N, 0, 0, 1e6, 1e9);
check('Starke Kurve (Sd1d1) nicht schlechter als vorher', strong <= 0.5, strong.toFixed(2) + ' dB');
const sse = Prep.smooth(noisy, { targetDb: 30 }), untouched = sse.report.find(r => r.i === 2 && r.j === 0);
let same = true; for (let p = 0; p < m; p++) for (const e of [4, 5]) if (sse.net.samples[p][e] !== noisy.samples[p][e]) same = false;
check('Single Ended: starke Durchgangskurve S31 bleibt bitgleich', same && untouched.changed === 0);

// Reduktion, gemeinsames Raster
const rc = Prep.reduceCommon(truth, { tolDb: -46, floorDb: -100 });
check('Glatte Messung: gemeinsames Raster deutlich kleiner (unter 40 %)', rc.idx.length < 0.4 * m, rc.idx.length + ' von ' + m);
check('Gemeinsames Raster: Prüfung an allen Punkten bestanden', rc.check.ok, 'größter Fehler ' + rc.check.worst.toFixed(3));
check('Behaltene Punkte tragen die Originalwerte', rc.net.samples.every((s, k) => s.every((v, e) => v === truth.samples[rc.idx[k]][e])));
const rn = Prep.reduceCommon(noisy, { tolDb: -46, floorDb: -74 });
check('Verrauschte Messung mit Grenze −74 dB: Prüfung bestanden', rn.check.ok, rn.idx.length + ' Punkte, größter Fehler ' + rn.check.worst.toFixed(3));

// Kompaktformat (je Kurve eigene Stützpunkte)
const c = Prep.compact(truth, { tolDb: -46, floorDb: -100, created: '2026-12-16T00:00:00Z' }), js = JSON.stringify(c), back2 = Prep.expand(JSON.parse(js));
const chk = Prep.compare(truth, back2, { tolDb: -46, floorDb: -100 });
const knots = c.traces.map(t => t.k.length).sort((a, b) => a - b);
check('Kompakt: Rückrechnung aus JSON an allen Punkten innerhalb der Grenze', chk.ok, 'größter Fehler ' + chk.worst.toFixed(3) + ' der Grenze');
check('Kompakt: je Kurve eigene Stützpunktzahl (nicht alle gleich)', knots[0] !== knots[knots.length - 1], knots[0] + ' … ' + knots[knots.length - 1]);
check('Kompakt: Schema und Raster', c.schema === 'simonlation.sparam-compact/1' && c.grid.kind === 'log' && back2.freq.length === m);

// Touchstone
const ts = Prep.toTouchstone(rc.net, ['Test']);
const lines = ts.trim().split('\n');
check('Touchstone: Optionszeile und Zeilenzahl (4 Zeilen je Frequenz)', lines[1] === '# Hz S RI R 50' && lines.length === 2 + 4 * rc.idx.length);
let tsErr = 0; try { Prep.toTouchstone({ ...truth, refs: [50, 50, 50, 75] }); } catch { tsErr = 1; }
check('Touchstone 1: ungleiche Bezugsimpedanzen werden abgelehnt', tsErr === 1);

// Mitteln
const a2 = { ...truth, samples: truth.samples.map(s => s.map(v => v + sig * gauss())) }, av = Prep.average([noisy, a2]);
check('Mitteln zweier Messungen: Rauschen sinkt (Fehler kleiner als bei einer)', band(Prep.toMixed(av.net, pairs).net, 2, 0, 1e6, 1e9) < band(N, 2, 0, 1e6, 1e9) - 2);
let avErr = 0; try { Prep.average([truth, { ...truth, freq: freq.map(f => f * 1.01) }]); } catch { avErr = 1; }
check('Mitteln lehnt verschiedene Frequenzraster ab', avErr === 1);

console.log((fail ? 'FAIL' : 'PASS') + ' · Aufbereitung · Kern · ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
