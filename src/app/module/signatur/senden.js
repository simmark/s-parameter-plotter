// module/signatur/senden – Weitergeben: Signatur-Dateien speichern (S-Bild, SBZ, Klang, Messpaket) und optisch senden (Strom aus Bildern).
import { $, actionButton, esc, toast } from '../../basis/dom.js';
import { registerActions } from '../../basis/erweiterung.js';
import { tx } from '../../basis/sprache.js';
import { saveBlob } from '../../oberflaeche/export.js';
import { checkbox, settingsFor, withProfile } from './profil.js';

// Konverter mit Sender und Empfänger als einzelne Datei für den Laptop: Vorlage aus der Seite, Kern eingesetzt, läuft offline.
function converterHtml() {
  const template = $('sbild-konverter').textContent.replace(/<\\script/g, '<script').replace(/<\\\/script/g, '</script'), core = $('sbild-core').textContent;
  return template.replace('/*CORE*/', () => core);
}
function saveConverter() {
  try {
    const html = converterHtml();
    saveBlob(new Blob([html], { type: 'text/html' }), 'SBILD-Konverter.html');
    toast('SBILD-Konverter.html · ' + (html.length / 1024).toFixed(0) + ' kB · ' + tx('läuft offline, mit Sender und Empfänger', 'works offline, with sender and receiver'));
  } catch (error) { toast(error.message); }
}

let source = () => null; // () => { item, meas, setup }
const setSource = fn => { source = fn; };
const stem = name => String(name || 'Messung').replace(/\.[A-Za-z0-9]+$/, '').replace(/[^\p{L}\p{N} ._-]+/gu, '_').slice(0, 80);
const stamp = () => new Date().toISOString().slice(0, 10);

async function original(item) { return new Uint8Array(await (await item.getFile()).arrayBuffer()); }

async function build(kind) {
  const s = source();
  if (!s) throw new Error(tx('Keine Messung geöffnet.', 'No measurement open.'));
  const { meas, setup, item } = s, base = stem(meas.name || item.name), o = { domain: setup.domain, pairs: setup.pairs, embedOriginal: true, q: 0.1, bits: 16, settings: settingsFor(item) };
  if (kind === 'png') return { name: base + '.sbild.png', mime: 'image/png', bytes: (await SBCore.encodePng([meas], o)).bytes };
  if (kind === 'sbz') return { name: base + '.sbz', mime: 'application/octet-stream', bytes: (await SBCore.encodeSbz([meas], o)).bytes };
  if (kind === 'stereo' || kind === 'matrix') return { name: base + '.klang-' + (kind === 'stereo' ? 'stereo' : 'matrix') + '.wav', mime: 'audio/wav', bytes: SBCore.toWav(meas, { domain: setup.domain, pairs: setup.pairs, mode: kind, settings: settingsFor(item) }).bytes };
  if (kind === 'zip') {
    const files = [{ name: base + '.sbild.png', data: (await SBCore.encodePng([meas], o)).bytes }, { name: base + '.sbz', data: (await SBCore.encodeSbz([meas], o)).bytes },
      { name: (meas.name || item.name), data: withProfile(await original(item), item) }];
    return { name: base + ' Messpaket ' + stamp() + '.zip', mime: 'application/zip', bytes: await SBCore.zipWrite(files, { compress: true }) };
  }
  throw new Error('Unbekanntes Format: ' + kind);
}

async function save(kind) {
  try {
    const out = await build(kind);
    saveBlob(new Blob([out.bytes], { type: out.mime }), out.name);
    toast(out.name + ' · ' + (out.bytes.length / 1024).toFixed(1) + ' kB');
  } catch (error) { toast(error.message); }
}

function exportCard() {
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Speichern und weitergeben', 'Save and share') + '</h2><p>' +
    tx('Dieselbe Messung als Bild, kompakte Datei, Klang oder Paket. Der Analyzer liest alle vier wieder ein (Datei öffnen oder hineinziehen).',
      'The same measurement as image, compact file, sound or package. The analyzer reads all four back (open the file or drop it in).') + '</p></div><div class="config-content"><div class="sig-bar">' +
    actionButton('S-Bild (PNG)', 'sig-save', 'png', 'button') + actionButton('SBZ ' + tx('(kompakt)', '(compact)'), 'sig-save', 'sbz', 'button') +
    actionButton(tx('Klang Stereo', 'Sound stereo'), 'sig-save', 'stereo', 'button') + actionButton(tx('Klang Matrix', 'Sound matrix'), 'sig-save', 'matrix', 'button') +
    actionButton(tx('Messpaket (ZIP)', 'Package (ZIP)'), 'sig-save', 'zip', 'button primary') + '</div>' +
    '<div class="sig-bar">' + actionButton(tx('Konverter mit Sender und Empfänger herunterladen (HTML)', 'Download converter with sender and receiver (HTML)'), 'sig-converter', '', 'button') + '</div>' +
    '<p class="sig-note">' + tx('Eine einzelne Datei für den Laptop: wandelt Messungen in Bild, SBZ und Klang um, sendet sie optisch und liest Sendefolgen. Läuft offline, ohne Fremdanfragen.',
      'A single file for the laptop: converts measurements to image, SBZ and sound, sends them optically and reads send streams. Works offline, no outside requests.') + '</p>' +
    checkbox(source()?.item) +
    '<p class="sig-note">' + tx('S-Bild und Messpaket enthalten auf Wunsch die Originaldatei; dann kommt sie beim Einlesen byteidentisch zurück. SBZ und Klang sind verlustbehaftet (Quantisierung).',
      'The S-image and the package carry the original file; it then comes back byte-identical. SBZ and sound are lossy (quantisation).') + '</p></div></section>';
}

// ---- Optischer Sender (SBO): Rahmen aus farbigen Feldern, Fontänencode, Rahmen laufen endlos ----
const modeText = k => ({
  0: '96 × 96 · 4', 1: '64 × 64 · 4', 2: '96 × 96 · 3', 3: '64 × 64 · 3', 4: '96 × 96 · 6', 5: '48 × 48 · 2 · ' + tx('sehr robust, langsamer', 'very robust, slower'),
  6: '64 × 64 · 4 · ' + tx('stark geschützt', 'strong protection'), 7: '64 × 64 · 3 · ' + tx('stark geschützt (empfohlen)', 'strong protection (recommended)'), 8: '48 × 48 · 2 · ' + tx('stark geschützt', 'strong protection'),
  9: '128 × 128 · 3 · ' + tx('Test: großes Raster, Vollbild', 'test: large grid, full screen'), 13: '256 × 256 · 3 · ' + tx('Test: sehr großes Raster, Vollbild, 4K-Kamera', 'test: very large grid, full screen, 4K camera')
}[k] || String(k));
const send = { timer: 0, seed: 0, stream: null, mode: 7, fps: 6, what: 'orig', picked: false, bytes: 0, cache: null };

// ---- Inhalte zum Senden: Original, komprimiert (0,1 %), stark komprimiert (geglättet + 0,5 %), SBZ ----
// Komprimiert heißt: je Kurve eigene Stützpunkte (simonlation.sparam-compact/1), beim Empfang auf alle Originalpunkte zurückgerechnet.
const WHAT = {
  orig: () => tx('Original (exakt)', 'Original (exact)'),
  compact: () => tx('Komprimiert (≤ 0,1 % Abweichung)', 'Compressed (≤ 0.1 % deviation)'),
  max: () => tx('Stark komprimiert (geglättet, ≤ 0,5 %)', 'Strongly compressed (smoothed, ≤ 0.5 %)'),
  sbz: () => tx('SBZ (auch für den Konverter)', 'SBZ (also for the converter)'),
};
const netOf = meas => {
  const N = meas.N, k = meas.f.length, NN = N * N, samples = [];
  for (let p = 0; p < k; p++) { const s = new Float64Array(2 * NN); for (let e = 0; e < NN; e++) { s[2 * e] = meas.re[p * NN + e]; s[2 * e + 1] = meas.im[p * NN + e]; } samples.push(s); }
  return { name: meas.name, n: N, refs: Array(N).fill(meas.z0 || 50), freq: Float64Array.from(meas.f), samples };
};
// Messgrenze für die Kompression: geschätztes Rauschen (Median über alle Kurven) + 6 dB.
function floorOf(net) {
  const med = Prep.traces(net).map(t => { const s = Array.from(Prep.noise(net.freq, t).sigma).sort((a, b) => a - b); return s[s.length >> 1]; }).sort((a, b) => a - b);
  return Math.round(Prep.dbOf(med[med.length >> 1]) + 6);
}
async function sha256(bytes) { try { const h = await crypto.subtle.digest('SHA-256', bytes); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); } catch { return ''; } }
async function compactPayload(s, strong) {
  const net = netOf(s.meas), bytes = await original(s.item), floorDb = floorOf(net), name = s.meas.name || s.item.name;
  const pairs = s.setup.domain === 'mm' && s.setup.pairs?.length ? s.setup.pairs : null;
  const work = strong ? Prep.smooth(net, { pairs, targetDb: 30, maxN: 33 }) : null;
  const tolDb = strong ? -46 : -60;
  // Gespeichert wird immer Single Ended: so gilt die Grenze für jedes Element der Datei (geglättet wird bei Paaren im Mixed Mode).
  const c = Prep.compact(work ? work.net : net, { tolDb, floorDb, source: { name, sha256: await sha256(bytes), points: net.freq.length } });
  c.name = name; c.settings = settingsFor(s.item) || undefined;
  c.prep = strong ? { smoothed: { domain: pairs ? 'mm' : 'se', pairs, targetDb: 30, maxN: 33, changed: work.report.reduce((a, r) => a + r.changed, 0) } } : {};
  const check = Prep.compare(work ? work.net : net, Prep.expand(JSON.parse(JSON.stringify(c))), { tolDb, floorDb });
  if (!check.ok) throw new Error(tx('Kompression außerhalb der Grenze – bitte „Original“ senden.', 'Compression outside the limit – please send “Original”.'));
  return SBCore.sbo.packFile(stem(name) + '.spc.json', new TextEncoder().encode(JSON.stringify(c)));
}
const cacheKey = s => s ? s.item.id + '|' + s.setup.domain + '|' + JSON.stringify(s.setup.pairs) + '|' + JSON.stringify(settingsFor(s.item)) : '';

async function build1(s, kind) {
  if (kind === 'orig') return SBCore.sbo.packFile(s.meas.name || s.item.name, withProfile(await original(s.item), s.item));
  if (kind === 'compact') return compactPayload(s, false);
  if (kind === 'max') return compactPayload(s, true);
  return (await SBCore.encodeSbz([s.meas], { domain: s.setup.domain, pairs: s.setup.pairs, q: 0.1, settings: settingsFor(s.item) })).bytes;
}
async function payload(kind) {
  const s = source();
  if (!s) throw new Error(tx('Keine Messung geöffnet.', 'No measurement open.'));
  const key = cacheKey(s);
  if (send.cache?.key !== key) send.cache = { key, data: {} };
  return (send.cache.data[kind] ||= await build1(s, kind));
}
// Größen aller Inhalte ausrechnen und in der Auswahl zeigen; ohne eigene Wahl wird bei großen Dateien „komprimiert“ vorgewählt.
async function estimateSizes() {
  const s = source(), sel = $('sig-send-what'); if (!s || !sel) return;
  const info = $('sig-send-sizes'), sizes = {};
  for (const kind of Object.keys(WHAT)) {
    try { sizes[kind] = (await payload(kind)).length; } catch { sizes[kind] = null; }
    const opt = sel.querySelector('option[value="' + kind + '"]');
    if (opt && sizes[kind]) { const est = SBCore.sbo.estimate(sizes[kind], send.mode, send.fps, 0.1); opt.textContent = WHAT[kind]() + ' · ' + (sizes[kind] / 1024).toFixed(1) + ' kB · ≈ ' + est.frames + tx(' Rahmen', ' frames'); }
  }
  if (!send.picked && sizes.orig && sizes.compact && sizes.orig > 60 * 1024 && !send.timer) { send.what = 'compact'; sel.value = 'compact'; }
  if (info) info.textContent = tx('Original kommt bytegleich an. „Komprimiert“ und „Stark komprimiert“ werden beim Empfang auf alle ' + s.meas.f.length + ' Originalpunkte zurückgerechnet; „stark“ glättet vorher nahe der Messgrenze. Die Abweichung steht im Kopf der empfangenen Datei.',
    'The original arrives byte-identical. “Compressed” and “Strongly compressed” are recomputed on all ' + s.meas.f.length + ' original points on receipt; “strongly” smooths near the measurement limit first. The deviation is written into the header of the received file.');
}
function stopSend() {
  clearInterval(send.timer); send.timer = 0;
  const button = $('sig-send-go'); if (button) button.textContent = tx('Senden starten', 'Start sending');
}
function frame() {
  const canvas = $('sig-send-canvas');
  if (!canvas || !send.stream || !document.body.contains(canvas)) { stopSend(); return; }
  send.stream.draw(send.seed, canvas, cellPx());
  canvas.dataset.live = '1';
  const text = $('sig-send-state');
  if (text) text.textContent = tx('Rahmen ', 'Frame ') + send.seed + ' · ' + send.stream.K + tx(' Blöcke nötig', ' blocks needed');
  send.seed = (send.seed + 1) & 0xffff;
}
async function startSend() {
  if (send.timer) { stopSend(); return; }
  try {
    const data = await payload(send.what);
    send.stream = SBCore.sbo.stream(data, send.mode); send.seed = 0; send.bytes = data.length;
    frame();
    send.timer = setInterval(frame, 1000 / send.fps);
    $('sig-send-go').textContent = tx('Senden stoppen', 'Stop sending');
    const est = SBCore.sbo.estimate(data.length, send.mode, send.fps, 0.1);
    $('sig-send-est').textContent = tx((data.length / 1024).toFixed(1) + ' kB in ' + est.K + ' Blöcken; etwa ' + est.frames + ' Rahmen bis alles da ist, bei ' + send.fps + ' Rahmen/s ungefähr ' + est.seconds.toFixed(1) + ' s (Rechnung, nicht gemessen).',
      (data.length / 1024).toFixed(1) + ' kB in ' + est.K + ' blocks; about ' + est.frames + ' frames until complete, at ' + send.fps + ' frames/s roughly ' + est.seconds.toFixed(1) + ' s (calculated, not measured).');
  } catch (error) { toast(error.message); }
}
// Pixel je Feld: 64er Raster wie bisher 8 px; große Raster kleiner, damit das Bild in den Bildschirm passt (256 × 4 px ≈ 1100 px mit Rand).
const cellPx = () => { const g = SBCore.sbo.MODES[send.mode]?.[0] || 64; return g >= 256 ? 4 : g >= 128 ? 6 : 8; };
function fullscreen() { const canvas = $('sig-send-canvas'); canvas?.requestFullscreen?.().catch(() => toast(tx('Vollbild wird hier nicht erlaubt.', 'Full screen is not allowed here.'))); }

function sendCard() {
  const modes = Object.keys(SBCore.sbo.MODES).map(k => '<option value="' + k + '"' + (+k === send.mode ? ' selected' : '') + '>' + esc(modeText(k)) + '</option>').join('');
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Optisch senden', 'Send optically') + '</h2><p>' +
    tx('Zeigt die Messung als laufende Folge farbiger Rahmen. Ein Handy mit dem Empfänger liest sie über die Kamera. Das ist in der Simulation geprüft, noch nicht mit einem echten Handy.',
      'Shows the measurement as a running series of coloured frames. A phone running the receiver reads them with its camera. Checked in simulation, not yet with a real phone.') + '</p></div><div class="config-content">' +
    '<div class="sig-bar"><label>' + tx('Inhalt', 'Content') + ' <select id="sig-send-what">' + Object.keys(WHAT).map(k => '<option value="' + k + '"' + (send.what === k ? ' selected' : '') + '>' + esc(WHAT[k]()) + '</option>').join('') + '</select></label>' +
    '<label>' + tx('Raster · Stufen', 'Grid · levels') + ' <select id="sig-send-mode">' + modes + '</select></label>' +
    '<label>' + tx('Rahmen/s', 'Frames/s') + ' <select id="sig-send-fps">' + [3, 4, 6, 8, 10].map(v => '<option' + (v === send.fps ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>' +
    actionButton(send.timer ? tx('Senden stoppen', 'Stop sending') : tx('Senden starten', 'Start sending'), 'sig-send', '', 'button primary', '', ' id="sig-send-go"') +
    actionButton(tx('Vollbild', 'Full screen'), 'sig-send-full', '', 'button') + '</div>' +
    '<div class="sig-stage"><canvas id="sig-send-canvas" width="8" height="8" aria-label="' + tx('Sendebild', 'Transmit frame') + '"></canvas></div>' +
    '<p class="sig-note" id="sig-send-sizes">' + tx('Größen werden berechnet …', 'Computing sizes …') + '</p>' +
    '<p class="sig-note" id="sig-send-state">' + tx('Noch nicht gestartet.', 'Not started yet.') + '</p><p class="sig-note" id="sig-send-est"></p></div></section>' + (setTimeout(() => estimateSizes().catch(() => {}), 30) ? '' : '');
}

registerActions({ 'sig-save': value => save(value), 'sig-converter': saveConverter, 'sig-send': () => startSend(), 'sig-send-full': fullscreen });
document.addEventListener('change', event => {
  const id = event.target.id;
  if (id === 'sig-send-what') { send.what = event.target.value; send.picked = true; }
  else if (id === 'sig-send-mode') send.mode = Number(event.target.value);
  else if (id === 'sig-send-fps') send.fps = Number(event.target.value);
  else return;
  if (id !== 'sig-send-what') estimateSizes().catch(() => {});
  if (send.timer) { stopSend(); startSend(); }
});

export { setSource, exportCard, sendCard, stopSend };
