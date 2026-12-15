// module/signatur/messung – Messung für die Signatur-Ansichten: aus der Sitzung lesen und in Kanäle zerlegen.
// Gelesen wird die Datei der Sitzung selbst (nicht der Rechenstand der App), damit Kopfzeilen und Originalbytes erhalten bleiben.
import { session, sessionItem } from '../../dateien/sitzung.js';

const measCache = new Map();
const isSnp = item => /\.s\d+p$/i.test(item?.name || '');
const current = () => sessionItem(session.current) || null;
const snpItems = () => session.items.filter(isSnp);

async function measurement(item) {
  if (!isSnp(item)) throw new Error('Keine Touchstone-Datei (.sNp).');
  const key = item.id + '|' + (item.entryId ?? '') + '|' + item.name + '|' + (item.size ?? '');
  if (measCache.has(key)) return measCache.get(key);
  const file = await item.getFile();
  const { list } = await SBCore.readAny(item.name, new Uint8Array(await file.arrayBuffer()));
  const meas = list[0]?.meas;
  if (!meas) throw new Error('Datei lässt sich nicht lesen.');
  measCache.set(key, meas);
  if (measCache.size > 24) measCache.delete(measCache.keys().next().value);
  return meas;
}

// Standardaufbau: Mixed Mode mit den üblichen Paaren, sonst Single Ended. pairsText: "1-3, 2-4" (1-basiert) oder leer.
function parsePairs(text, N) {
  const out = [], used = new Set();
  for (const part of String(text || '').split(/[,;]/)) {
    const m = /^\s*(\d+)\s*[-–/]\s*(\d+)\s*$/.exec(part);
    if (!m) continue;
    const a = +m[1] - 1, b = +m[2] - 1;
    if (a < 0 || b < 0 || a >= N || b >= N || a === b || used.has(a) || used.has(b)) return null;
    used.add(a); used.add(b); out.push([a, b]);
  }
  return out.length ? out : null;
}
const pairsText = pairs => pairs.map(([a, b]) => (a + 1) + '-' + (b + 1)).join(', ');

function setupOf(meas, domain, text) {
  const pairs = parsePairs(text, meas.N) || SBCore.defaultPairs(meas.N);
  return { domain: domain === 'se' || !pairs.length ? 'se' : 'mm', pairs };
}

// Kanäle: Name → { re, im } über der Frequenz. Mixed Mode wird einmal gerechnet; Z aus S21 der Differenz- und Gleichtaktpaare.
function channelSet(meas, setup) {
  const N = meas.N, n = meas.f.length, NN = N * N, mm = setup.domain === 'mm';
  const names = SBCore.paramNames(N, setup.domain, mm ? setup.pairs : null);
  const src = mm ? SBCore.toMixedMode(meas, setup.pairs) : meas;
  const lf = new Float64Array(n);
  for (let k = 0; k < n; k++) lf[k] = Math.log10(meas.f[k]);
  const store = new Map();
  const channel = name => {
    if (store.has(name)) return store.get(name);
    let out = null;
    if (name === 'Zdm' || name === 'Zcm') {
      const s = channel(name === 'Zdm' ? 'Sdd21' : 'Scc21'), ref = name === 'Zdm' ? 2 * meas.z0 : meas.z0 / 2;
      if (s) {
        out = { re: new Float64Array(n), im: new Float64Array(n) };
        for (let k = 0; k < n; k++) {
          const a = s.re[k], b = s.im[k], d = a * a + b * b || 1e-30, nr = 1 - a, ni = -b;
          out.re[k] = 2 * ref * (nr * a + ni * b) / d; out.im[k] = 2 * ref * (ni * a - nr * b) / d;
        }
      }
    } else {
      const idx = names.indexOf(name);
      if (idx >= 0) {
        out = { re: new Float64Array(n), im: new Float64Array(n) };
        for (let k = 0; k < n; k++) { out.re[k] = src.re[k * NN + idx]; out.im[k] = src.im[k * NN + idx]; }
      }
    }
    store.set(name, out);
    return out;
  };
  const hasZ = mm && names.includes('Sdd21') && names.includes('Scc21');
  return { names, channel, lf, f: meas.f, n, N, z0: meas.z0, mm, pairs: setup.pairs, hasZ };
}

// Vorbelegung der Spuren je nach Aufbau
const defaultTracks = set => set.mm ? ['Sdd21', 'Sdd11', 'Scc21', 'Sdc21'].filter(n => set.names.includes(n)) : ['S11', 'S21', 'S12', 'S22'].filter(n => set.names.includes(n));
const defaultStereo = set => set.mm ? ['Sdd21', 'Scc21'].filter(n => set.names.includes(n)) : ['S21', 'S12'].filter(n => set.names.includes(n));

export { isSnp, current, snpItems, measurement, parsePairs, pairsText, setupOf, channelSet, defaultTracks, defaultStereo };
