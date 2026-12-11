// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// module/demos/microstrip – Zwei TDR-Beispiele mit vorgeladenen Einstellungen: Microstrip 50 Ω Single Ended (2-Port) und 100 Ω
// differentiell (4-Port), je mit Steckerübergängen an beiden Enden (Stecker, kapazitive Launch-Fläche, induktiver Übergang).
// Die Daten sind synthetisch (verlustbehaftete Leitungsabschnitte, ABCD-Kette), harmonisches Raster 10 MHz … 6 GHz, wie für Low-Pass-TDR.
import { toast } from '../../basis/dom.js';
import { action, registerActions } from '../../basis/erweiterung.js';
import { tx } from '../../basis/sprache.js';
import { state } from '../../basis/zustand.js';
import { persistSettings } from '../../dateien/einstellungen.js';
import { importFile } from '../../dateien/sitzung.js';

const EPS = 3.3;   // εeff einer FR4-Microstrip, VF ≈ 0,55
// Abschnitte [Z (Ω, je Leiter), Laufzeit (s), Verlust (Neper bei 1 GHz je ns)]
const SE = [[50, 80e-12], [38, 70e-12], [64, 60e-12], [53, 900e-12, 0.04], [61, 60e-12], [41, 70e-12], [50, 80e-12]];
const DIFF = [[50, 80e-12], [42, 70e-12], [58, 60e-12], [51, 900e-12, 0.04], [56, 60e-12], [44, 70e-12], [50, 80e-12]];   // je Leiter: Zdiff = 2·Z

const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], add = (a, b) => [a[0] + b[0], a[1] + b[1]], sc = (a, k) => [a[0] * k, a[1] * k];
function sparams(sections, f, z0 = 50) {
  let A = [1, 0], B = [0, 0], C = [0, 0], D = [1, 0];
  for (const [Z, td, loss = 0] of sections) {
    const th = 2 * Math.PI * f * td, al = loss * Math.sqrt(f / 1e9) * td * 1e9;
    const ch = [Math.cosh(al) * Math.cos(th), Math.sinh(al) * Math.sin(th)], sh = [Math.sinh(al) * Math.cos(th), Math.cosh(al) * Math.sin(th)];
    [A, B, C, D] = [add(mul(A, ch), mul(B, sc(sh, 1 / Z))), add(mul(A, sc(sh, Z)), mul(B, ch)), add(mul(C, ch), mul(D, sc(sh, 1 / Z))), add(mul(C, sc(sh, Z)), mul(D, ch))];
  }
  const den = add(add(A, sc(B, 1 / z0)), add(sc(C, z0), D)), m = den[0] ** 2 + den[1] ** 2, dv = x => [(x[0] * den[0] + x[1] * den[1]) / m, (x[1] * den[0] - x[0] * den[1]) / m];
  const det = add(mul(A, D), sc(mul(B, C), -1));
  return { S11: dv(add(add(A, sc(B, 1 / z0)), sc(add(sc(C, z0), D), -1))), S22: dv(add(add(D, sc(B, 1 / z0)), sc(add(sc(C, z0), A), -1))), S21: dv([2, 0]), S12: dv(sc(det, 2)) };
}
const freqs = Array.from({ length: 600 }, (_, k) => (k + 1) * 10e6);
const fmt = v => v.toPrecision(10);
function touchstone(kind) {
  const head = ['! S-Parameter Analyzer · Beispiel: ' + (kind === 'se' ? 'Microstrip 50 Ohm Single Ended' : 'Microstrip 100 Ohm differentiell (Ports 1,2 = Seite A P/N, 3,4 = Seite B P/N)'),
    '! synthetisch: Stecker 50 Ohm, Launch kapazitiv, Uebergang induktiv, Leitung 900 ps (eps_eff 3,3, ca. 150 mm), Gegenseite anders bestueckt', '# Hz S RI R 50'];
  if (kind === 'se') return [...head, ...freqs.map(f => { const s = sparams(SE, f); return f + ' ' + [s.S11, s.S21, s.S12, s.S22].flat().map(fmt).join(' '); })].join('\n') + '\n';
  return [...head, ...freqs.map(f => {
    const s = sparams(DIFF, f), Z = [0, 0], M = [[s.S11, Z, s.S12, Z], [Z, s.S11, Z, s.S12], [s.S21, Z, s.S22, Z], [Z, s.S21, Z, s.S22]];
    return f + ' ' + M.map(r => r.flat().map(fmt).join(' ')).join('\n ');
  })].join('\n') + '\n';
}
const until = (test, ms = 15000) => new Promise((resolve, reject) => { const t0 = Date.now(); const tick = () => test() ? resolve() : Date.now() - t0 > ms ? reject(new Error('timeout')) : setTimeout(tick, 60); tick(); });

async function openDemo(kind) {
  const name = kind === 'se' ? 'Beispiel Microstrip 50 Ohm SE.s2p' : 'Beispiel Microstrip 100 Ohm diff.s4p';
  try {
    await importFile(new File([touchstone(kind)], name, { type: 'text/plain' }));
    await until(() => state.dataset?.name === name && state.network);
    if (kind === 'diff') { action('pair-preset')?.('adjacent'); await until(() => state.config.pairs.length === 2 && state.network && state.layout?.hasMixed); state.basis = 'mm'; await until(() => state.network?.mm?.length); }
    else state.basis = 'se';
    const key = kind === 'se' ? 'P1' : 'D1', other = kind === 'se' ? 'P2' : 'D2', basis = kind === 'se' ? 'se' : 'mm', spec = basis + '|' + other + ':' + other;
    state.time = { ...(state.time || {}), row: key, col: key, mode: 'tdr', window: 'kaiser', beta: 6, rise: 0, tmax: 3.2e-9, axis: 'length', eps: EPS,
      zNom: kind === 'se' ? 50 : 100, zTol: 10, extra: [spec], tr: { [spec]: { dt: 0, mirror: true, hidden: false } }, view: null, seg: true, mirrorT: 0, m1: 0, m2: 0, cache: null, eye: null };
    persistSettings();
    action('tab')?.('time');
    toast(tx(kind === 'se' ? 'Beispiel: Microstrip 50 Ω, TDR von Port 1, Gegenseite (Port 2) gespiegelt, Längenachse mit εeff 3,3' : 'Beispiel: differentielle Microstrip 100 Ω, TDR Sdd11, Gegenseite (Sdd22) gespiegelt, Längenachse mit εeff 3,3',
      kind === 'se' ? 'Example: microstrip 50 Ω, TDR from port 1, other end (port 2) mirrored, length axis with εeff 3.3' : 'Example: differential microstrip 100 Ω, TDR Sdd11, other end (Sdd22) mirrored, length axis with εeff 3.3'));
  } catch (error) {
    toast(tx('Beispiel ließ sich nicht öffnen: ', 'Example could not be opened: ') + error.message);
  }
}

registerActions({ 'demo-ms': value => openDemo(value === 'diff' ? 'diff' : 'se') });

export { touchstone };
