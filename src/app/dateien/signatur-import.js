// dateien/signatur-import – Signatur-Dateien (S-Bild, SBZ, Klang) beim Import in Touchstone-Dateien zurückwandeln.
// Die Rechnung steckt im Kern SBCore. Hier wird nur entschieden, was eine Signatur-Datei ist, und das Ergebnis als normale
// Quelle (Touchstone) in den Import eingehängt; der Rest des Imports (Speicher, Sitzung, Tabs) bleibt unverändert.
import { toast } from '../basis/dom.js';
import { decodeText } from '../basis/rechnen.js';
import { tx } from '../basis/sprache.js';

// Eindeutige Namen aus dem Konverter. Eine ausdrücklich gewählte .png- oder .wav-Datei wird am Inhalt erkannt.
const SIGNATURE_NAME = /\.(?:sbild\.png|sbz|klang\.wav|spc\.json)$/i, MAYBE_NAME = /\.(?:png|wav)$/i;
const isSignatureName = name => SIGNATURE_NAME.test(name);

async function bytesOf(desc) {
  const data = await desc.read();
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return new Uint8Array(await data.arrayBuffer());
}

const baseName = path => String(path).replace(/^.*[\\/]/, '');
function touchstoneName(meas, fallback) {
  let name = baseName(meas.name || fallback).replace(/[\\/:*?"<>|]+/g, '_') || 'Messung';
  if (!/\.s\d+p$/i.test(name)) name = name.replace(/\.[A-Za-z0-9]+$/, '') + '.s' + meas.N + 'p';
  return name;
}
// Profilblock (Portpaare, Abschlüsse, Ansicht …) in eine Touchstone-Datei einfügen; ein vorhandener Block wird ersetzt. Die Messwerte bleiben unberührt.
function applyProfile(data, profile) {
  const text = RF.annotate(decodeText(data), RF.profileLines(profile));
  return new TextEncoder().encode(text);
}
const VIA = { 'S-Bild': 'S-Bild (PNG)', SBZ: 'SBZ', Klang: 'Klang (WAV)' };

// Eine Signatur-Quelle → Quellen für normale Messungen. Mit eingebettetem Original kommt die Datei byteidentisch zurück.
// Kompakte Übertragung (simonlation.sparam-compact/1): auf alle Originalpunkte zurückrechnen, Grenze und Herkunft in den Kopf.
function convertCompact(desc, bytes, have) {
  const c = JSON.parse(decodeText(bytes));
  if (c.schema !== 'simonlation.sparam-compact/1') throw new Error(tx('keine kompakte S-Parameter-Datei', 'not a compact S-parameter file'));
  const net = Prep.expandSE(c), src = baseName(c.source?.name || c.name || desc.name.replace(/\.spc\.json$/i, ''));
  const name = src.replace(/\.s\d+p$/i, '').replace(/[\\/:*?"<>|]+/g, '_') + '.s' + net.n + 'p';
  const sm = c.prep?.smoothed, pct = (100 * c.tol).toLocaleString('de-DE', { maximumFractionDigits: 2 });
  const head = ['Rekonstruiert aus kompakter Uebertragung ' + baseName(desc.name) + ': je Kurve eigene Stuetzpunkte, alle ' + net.freq.length + ' Punkte zurueckgerechnet (PCHIP ueber dB und Phase)',
    'Grenze beim Senden: ' + pct + ' % von |S| oder ' + c.floorDb + ' dB absolut' + (c.domain === 'mm' ? ' (im Mixed Mode)' : '') + ' - nicht das Original der Messung',
    ...(sm ? ['Vor dem Senden geglaettet nahe der Messgrenze (' + (sm.domain === 'mm' ? 'Mixed Mode' : 'Single Ended') + ', Ziel ' + sm.targetDb + ' dB, hoechstens ' + sm.maxN + ' Punkte, ' + sm.changed + ' Werte geaendert)'] : []),
    'Quelle: ' + src + (c.source?.sha256 ? ' (SHA-256 ' + c.source.sha256 + ')' : '')];
  let data = new TextEncoder().encode(Prep.toTouchstone(net, head)), profiled = 0;
  if (c.settings?.profile && !have.has(name.toLowerCase())) { try { data = applyProfile(data, c.settings.profile); profiled = 1; } catch { /* ohne Profil */ } }
  return { out: [{ path: desc.path, name, size: data.length, read: async () => new File([data], name), fromSignature: 'kompakt', exact: false }], warn: [], exact: 0, profiled };
}

async function convert(desc, bytes, have) {
  if (/\.spc\.json$/i.test(desc.name)) return convertCompact(desc, bytes, have);
  const { list, warn } = await SBCore.readAny(desc.name, bytes);
  if (!list.length) throw new Error(tx('keine Messung gefunden', 'no measurement found'));
  const used = new Set(), out = [];
  let exact = 0, profiled = 0;
  for (const { meas, via } of list) {
    let name = touchstoneName(meas, desc.name);
    for (let k = 2; used.has(name.toLowerCase()); k++) name = name.replace(/(\.s\d+p)$/i, '_' + k + '$1');
    used.add(name.toLowerCase());
    let data;
    if (meas.origDeflated) { data = await SBCore.util.inflate(meas.origDeflated); exact++; }
    else if (meas.origBytes) { data = meas.origBytes; exact++; }
    else {
      const note = '! Rekonstruiert aus ' + (VIA[via] || via) + ' ' + baseName(desc.name) + ' (mit Quantisierungsfehler, nicht das Original der Messung)';
      data = new TextEncoder().encode(SBCore.toTouchstone(meas, { header: [note, ...(meas.header || [])] }));
    }
    // Die Einstellungen reisen mit, damit eine neue Datei gleich richtig geöffnet wird. Gibt es die Datei in der Sitzung schon, bleiben deren Einstellungen und Bytes.
    if (meas.settings?.profile && !have.has(name.toLowerCase())) {
      try { data = applyProfile(data, meas.settings.profile); profiled++; } catch { /* Profil unlesbar: Datei bleibt ohne Profilblock */ }
    }
    out.push({ path: desc.path, name, size: data.length, read: async () => new File([data], name), fromSignature: via, exact: !!(meas.origDeflated || meas.origBytes) });
  }
  return { out, warn, exact, profiled };
}

// Ersetzt Signatur-Quellen in bag.files durch Touchstone-Quellen. Fehler landen in bag.errors, die übrigen Dateien laufen weiter.
async function expandSignatures(bag) {
  if (!bag.files.some(desc => MAYBE_NAME.test(desc.name) || isSignatureName(desc.name))) return;
  const files = [];
  let made = 0, exact = 0, sources = 0, profiled = 0;
  const have = new Set();
  try { for (const entry of await Store.entries('session')) have.add(String(entry.name).toLowerCase()); } catch { /* ohne Speicher: kein Abgleich */ }
  for (const desc of bag.files) {
    const sure = isSignatureName(desc.name);
    if (!sure && !MAYBE_NAME.test(desc.name)) { files.push(desc); continue; }
    try {
      const result = await convert(desc, await bytesOf(desc), have);
      files.push(...result.out);
      made += result.out.length; exact += result.exact; profiled += result.profiled; sources++;
      for (const message of result.warn) bag.errors.push(desc.name + ' · ' + message);
    } catch (error) {
      bag.errors.push(desc.name + ' · ' + (sure ? '' : tx('keine Signatur-Datei: ', 'not a signature file: ')) + error.message);
    }
  }
  // Ein Messpaket enthält dieselbe Messung mehrfach (Original, Bild, SBZ): je Name bleibt die genaueste Fassung.
  const rank = d => !d.fromSignature ? 0 : d.exact ? 1 : 2, best = new Map();
  for (const d of files) { const key = (d.path ? d.path + '/' : '') + d.name.toLowerCase(), old = best.get(key); if (!old || rank(d) < rank(old)) best.set(key, d); }
  bag.files = files.filter(d => best.get((d.path ? d.path + '/' : '') + d.name.toLowerCase()) === d);
  if (!made) return;
  const rebuilt = made - exact;
  toast(tx(
    made + (made === 1 ? ' Messung' : ' Messungen') + ' aus ' + (sources === 1 ? 'einer Signatur-Datei' : sources + ' Signatur-Dateien') + ' gelesen' +
      (exact ? ' · ' + exact + ' als Original' : '') + (rebuilt ? ' · ' + rebuilt + ' rekonstruiert (mit Quantisierungsfehler)' : '') + (profiled ? ' · mit Porteinstellungen' : ''),
    made + (made === 1 ? ' measurement' : ' measurements') + ' read from ' + (sources === 1 ? 'one signature file' : sources + ' signature files') +
      (exact ? ' · ' + exact + ' as original' : '') + (rebuilt ? ' · ' + rebuilt + ' reconstructed (with quantisation error)' : '') + (profiled ? ' · with port settings' : '')));
}

export { SIGNATURE_NAME, isSignatureName, expandSignatures, applyProfile };
