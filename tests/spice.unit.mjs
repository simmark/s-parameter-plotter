// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// SPICE · Kern (Pro 0.4): dünn besetzter Löser gegen den dichten (gleiche S-Parameter), Laufzeit großer Modelle,
// kleine Modelle bleiben auf dem dichten Weg (bitgleich), Fortschritts-Callback ohne Einfluss auf das Ergebnis.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = fs.readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
const rf = html.match(/'use strict'; const RF = \(\(\) => \{[\s\S]*?\n\}\)\(\);/)?.[0] ?? html.match(/<script id="rf-core">([\s\S]*?)<\/script>/)[1];
const spiceSrc = html.match(/<script id="spice-core">([\s\S]*?)<\/script>/)[1];
const make = from => new Function(rf + '\n' + (from === null ? spiceSrc : spiceSrc.replace('const SPARSE_FROM = 64;', 'const SPARSE_FROM = ' + from + ';')) + '\nreturn Spice;')();
const S = make(null), dense = make(1e9), sparse = make(0);
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log((ok ? '  ok    ' : '  FAIL  ') + name + (detail ? ' · ' + detail : '')); };

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function randomNet(nodes, elements, pins) {
  let t = '.subckt RND ' + Array.from({ length: pins }, (_, i) => 'p' + i).join(' ') + '\n';
  const node = () => { const r = rnd(); return r < 0.08 ? '0' : r < 0.08 + pins / nodes ? 'p' + Math.floor(rnd() * pins) : 'n' + Math.floor(rnd() * nodes); };
  const inductors = [];
  for (let i = 0; i < elements; i++) {
    const type = 'RLC'[Math.floor(rnd() * 3)], a = node(); let b = node(); if (a === b) b = '0';
    t += type + i + ' ' + a + ' ' + b + ' ' + (type === 'R' ? 1 + rnd() * 1e3 : type === 'L' ? 1e-9 + rnd() * 1e-6 : 1e-13 + rnd() * 1e-9) + '\n';
    if (type === 'L') inductors.push('L' + i);
  }
  for (let k = 0; k + 1 < inductors.length && k < 10; k += 2) t += 'K' + k + ' ' + inductors[k] + ' ' + inductors[k + 1] + ' ' + (0.2 + 0.7 * rnd()).toFixed(3) + '\n';
  for (let i = 0; i < pins; i++) t += 'Rg' + i + ' p' + i + ' 0 1e6\n';
  return t + '.ends\n';
}
const freq = Float64Array.from({ length: 31 }, (_, i) => 1e3 * 1e7 ** (i / 30));
{
  let worst = 0, extraSolved = 0, lost = 0;
  for (let c = 0; c < 40; c++) {
    const lib = S.parse(randomNet(20 + Math.floor(rnd() * 80), 60 + Math.floor(rnd() * 200), 1 + Math.floor(rnd() * 6)), 'r.lib'), net = S.flatten(lib, lib.tops[0]);
    const a = dense.sparams(net, freq), b = sparse.sparams(net, freq);
    a.forEach((x, k) => { if (x && b[k]) for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(x[i] - b[k][i])); else if (x) lost++; else if (b[k]) extraSolved++; });
  }
  check('40 Zufallsnetze (R, L, C, K, bis 6 Tore): dünn = dicht bis 1e-9', worst < 1e-9, 'max |ΔS| ' + worst.toExponential(2));
  check('Kein Punkt, den der dichte Löser löst, geht dem dünnen verloren', lost === 0, 'verloren ' + lost + ', zusätzlich gelöst ' + extraSolved);
}
const foster = n => { let t = '.subckt VF p1 p2\n'; for (let i = 0; i < n; i++) t += `R${i} p1 n${i} ${10 + i}\nL${i} n${i} m${i} ${1e-9 * (i + 1)}\nC${i} m${i} p2 ${1e-12 * (i + 1)}\nRp${i} m${i} p2 1k\n`; return t + '.ends\n'; };
{
  const lib = S.parse(foster(100), 'vf.lib'), t0 = performance.now(), ds = S.dataset(lib, lib.tops[0], { f1: 1e3, f2: 1e9, n: 401 }), dt = performance.now() - t0;
  const ref = dense.dataset(lib, lib.tops[0], { f1: 1e3, f2: 1e9, n: 401 });
  let worst = 0; ds.samples.forEach((s, k) => s.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - ref.samples[k][i])); }));
  check('Vector-Fit-artiges Netz, 400 Bauteile: gleiche S-Parameter wie dicht', worst < 1e-10, worst.toExponential(1));
  check('… und unter 3 s für 401 Punkte (dicht: rund eine Minute)', dt < 3000, dt.toFixed(0) + ' ms');
  const big = S.parse(foster(1000), 'big.lib'), t1 = performance.now(), d2 = S.dataset(big, big.tops[0], { f1: 1e3, f2: 1e9, n: 201 });
  check('4000 Bauteile, 2002 Knoten: rechnet ohne Lücken', d2.samples.every(Boolean), (performance.now() - t1).toFixed(0) + ' ms');
}
{
  const lib = S.parse('.subckt LC a b\nL1 a m 10n\nC1 m b 1p\nR1 a b 1k\n.ends\n', 'lc.lib'), net = S.flatten(lib, lib.tops[0]);
  const a = S.sparams(net, freq), b = dense.sparams(net, freq);
  check('Kleines Modell: dichter Weg, bitgleich', a.every((x, k) => x.every((v, i) => Object.is(v, b[k][i]))));
  let calls = 0;
  const c = S.sparams(net, freq, 50, () => calls++);
  check('Fortschritt wird gemeldet und ändert nichts', calls === freq.length - 1 && c.every((x, k) => x.every((v, i) => Object.is(v, a[k][i]))), calls + ' Aufrufe');
}
console.log(`${fail ? 'FAIL' : 'PASS'} · SPICE · Kern · ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
