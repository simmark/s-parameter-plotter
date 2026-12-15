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
  6: '64 × 64 · 4 · ' + tx('stark geschützt', 'strong protection'), 7: '64 × 64 · 3 · ' + tx('stark geschützt (empfohlen)', 'strong protection (recommended)'), 8: '48 × 48 · 2 · ' + tx('stark geschützt', 'strong protection')
}[k] || String(k));
const send = { timer: 0, seed: 0, stream: null, mode: 7, fps: 6, what: 'sbz', bytes: 0 };

async function payload(kind) {
  const s = source();
  if (!s) throw new Error(tx('Keine Messung geöffnet.', 'No measurement open.'));
  if (kind === 'orig') return SBCore.sbo.packFile(s.meas.name || s.item.name, withProfile(await original(s.item), s.item));
  return (await SBCore.encodeSbz([s.meas], { domain: s.setup.domain, pairs: s.setup.pairs, q: 0.1, settings: settingsFor(s.item) })).bytes;
}
function stopSend() {
  clearInterval(send.timer); send.timer = 0;
  const button = $('sig-send-go'); if (button) button.textContent = tx('Senden starten', 'Start sending');
}
function frame() {
  const canvas = $('sig-send-canvas');
  if (!canvas || !send.stream || !document.body.contains(canvas)) { stopSend(); return; }
  send.stream.draw(send.seed, canvas, 8);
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
function fullscreen() { const canvas = $('sig-send-canvas'); canvas?.requestFullscreen?.().catch(() => toast(tx('Vollbild wird hier nicht erlaubt.', 'Full screen is not allowed here.'))); }

function sendCard() {
  const modes = Object.keys(SBCore.sbo.MODES).map(k => '<option value="' + k + '"' + (+k === send.mode ? ' selected' : '') + '>' + esc(modeText(k)) + '</option>').join('');
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Optisch senden', 'Send optically') + '</h2><p>' +
    tx('Zeigt die Messung als laufende Folge farbiger Rahmen. Ein Handy mit dem Empfänger liest sie über die Kamera. Das ist in der Simulation geprüft, noch nicht mit einem echten Handy.',
      'Shows the measurement as a running series of coloured frames. A phone running the receiver reads them with its camera. Checked in simulation, not yet with a real phone.') + '</p></div><div class="config-content">' +
    '<div class="sig-bar"><label>' + tx('Inhalt', 'Content') + ' <select id="sig-send-what"><option value="sbz"' + (send.what === 'sbz' ? ' selected' : '') + '>SBZ (' + tx('klein', 'small') + ')</option>' +
    '<option value="orig"' + (send.what === 'orig' ? ' selected' : '') + '>' + tx('Originaldatei (exakt)', 'Original file (exact)') + '</option></select></label>' +
    '<label>' + tx('Raster · Stufen', 'Grid · levels') + ' <select id="sig-send-mode">' + modes + '</select></label>' +
    '<label>' + tx('Rahmen/s', 'Frames/s') + ' <select id="sig-send-fps">' + [3, 4, 6, 8, 10].map(v => '<option' + (v === send.fps ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>' +
    actionButton(send.timer ? tx('Senden stoppen', 'Stop sending') : tx('Senden starten', 'Start sending'), 'sig-send', '', 'button primary', '', ' id="sig-send-go"') +
    actionButton(tx('Vollbild', 'Full screen'), 'sig-send-full', '', 'button') + '</div>' +
    '<div class="sig-stage"><canvas id="sig-send-canvas" width="8" height="8" aria-label="' + tx('Sendebild', 'Transmit frame') + '"></canvas></div>' +
    '<p class="sig-note" id="sig-send-state">' + tx('Noch nicht gestartet.', 'Not started yet.') + '</p><p class="sig-note" id="sig-send-est"></p></div></section>';
}

registerActions({ 'sig-save': value => save(value), 'sig-converter': saveConverter, 'sig-send': () => startSend(), 'sig-send-full': fullscreen });
document.addEventListener('change', event => {
  const id = event.target.id;
  if (id === 'sig-send-what') send.what = event.target.value;
  else if (id === 'sig-send-mode') send.mode = Number(event.target.value);
  else if (id === 'sig-send-fps') send.fps = Number(event.target.value);
  else return;
  if (send.timer) { stopSend(); startSend(); }
});

export { setSource, exportCard, sendCard, stopSend };
