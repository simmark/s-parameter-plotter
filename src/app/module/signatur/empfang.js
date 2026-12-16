// module/signatur/empfang – Empfangen: Kamera (oder Fotos einer Sendefolge) lesen, Blöcke sammeln, fertige Datei in den Import geben.
import { expandFiles } from '../../dateien/quellen.js';
import { ingest } from '../../dateien/import.js';
import { $, actionButton, esc, toast } from '../../basis/dom.js';
import { registerActions } from '../../basis/erweiterung.js';
import { tx } from '../../basis/sprache.js';

const rx = { receiver: null, stream: null, running: false, canvas: null, last: null, frames: 0, found: 0 };
const secure = () => window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
// Letzter Status bleibt erhalten, auch wenn der Tab nach dem Import neu aufgebaut wird.
let lastSay = '';
const say = text => { lastSay = text; const el = $('sig-rx-state'); if (el) el.textContent = text; };

function statusText(s) {
  if (!s) return '';
  const part = s.K ? tx(s.rank + ' von ' + s.K + ' Blöcken', s.rank + ' of ' + s.K + ' blocks') : tx('noch kein Rahmen erkannt', 'no frame recognised yet');
  return part + ' · ' + tx(s.read + ' von ' + s.frames + ' Rahmen gelesen', s.read + ' of ' + s.frames + ' frames read');
}
function bar(s) {
  const el = $('sig-rx-bar');
  if (el) el.style.width = (s?.K ? Math.min(100, Math.round(100 * s.rank / s.K)) : 0) + '%';
}

async function finish() {
  const bytes = rx.receiver.result();
  await stopCamera();
  if (!bytes) { toast(tx('Empfang unvollständig.', 'Reception incomplete.')); return; }
  const name = SBCore.sbo.nameFor(bytes);
  say(tx('Fertig: ' + bytes.length + ' Bytes, Prüfsumme stimmt. Wird importiert …', 'Done: ' + bytes.length + ' bytes, checksum matches. Importing …'));
  let done = null;
  try { done = await ingest(await expandFiles([new File([bytes], name)])); } catch (error) { say(tx('Empfang vollständig, Import fehlgeschlagen: ', 'Received completely, import failed: ') + (error?.message || error)); return; }
  say(done === null
    ? tx('Empfang vollständig (' + bytes.length + ' Bytes), aber der Import hat die Datei abgelehnt; Meldung siehe Hinweis.', 'Received completely (' + bytes.length + ' bytes), but the import rejected the file; see the notice.')
    : tx('Empfangen und importiert (' + bytes.length + ' Bytes).', 'Received and imported (' + bytes.length + ' bytes).'));
}

// Ein Bild (ImageData) in den Empfänger geben. Gibt true zurück, wenn die Datei komplett ist.
function feed(image) {
  const r = rx.receiver.feed(image.data, image.width, image.height), s = rx.receiver.status();
  rx.frames++; if (r.ok) rx.found++;
  say(statusText(s) + (r.ok ? '' : ' · ' + tx('Rahmen nicht lesbar (' + (r.why || '?') + ')', 'frame not readable (' + (r.why || '?') + ')')));
  bar(s);
  return rx.receiver.done();
}

async function loop() {
  const video = $('sig-rx-video');
  while (rx.running && video) {
    if (video.readyState >= 2 && video.videoWidth) {
      const w = video.videoWidth, h = video.videoHeight, k = Math.min(1, 1280 / Math.max(w, h));
      rx.canvas ||= document.createElement('canvas');
      rx.canvas.width = Math.round(w * k); rx.canvas.height = Math.round(h * k);
      const ctx = rx.canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, rx.canvas.width, rx.canvas.height);
      if (feed(ctx.getImageData(0, 0, rx.canvas.width, rx.canvas.height))) { await finish(); return; }
    }
    await new Promise(resolve => setTimeout(resolve, 60));
  }
}

async function startCamera() {
  if (rx.running) { await stopCamera(); return; }
  if (!secure()) { toast(tx('Die Kamera geht nur über https oder localhost. Fotos der Sendefolge kann man trotzdem laden.', 'The camera needs https or localhost. Photos of the stream can still be loaded.')); return; }
  try {
    rx.receiver = SBCore.sbo.receiver(); rx.frames = 0; rx.found = 0;
    rx.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    const video = $('sig-rx-video');
    video.srcObject = rx.stream; await video.play();
    rx.running = true; video.parentElement.classList.add('on'); $('sig-rx-go').textContent = tx('Kamera aus', 'Camera off');
    say(tx('Kamera läuft. Das Sendebild vollständig ins Bild nehmen, ruhig halten.', 'Camera running. Keep the whole send image in view and hold still.'));
    loop();
  } catch (error) { toast(tx('Kamera nicht verfügbar: ', 'Camera not available: ') + error.message); await stopCamera(); }
}
async function stopCamera() {
  rx.running = false;
  rx.stream?.getTracks().forEach(track => track.stop()); rx.stream = null;
  const video = $('sig-rx-video'); if (video) { video.srcObject = null; video.parentElement.classList.remove('on'); }
  const go = $('sig-rx-go'); if (go) go.textContent = tx('Kamera starten', 'Start camera');
}

// Fotos oder Standbilder einer Sendefolge laden (Test ohne Kamera, oder Fotos aus der Galerie)
async function readPhotos(files) {
  rx.receiver = SBCore.sbo.receiver(); rx.frames = 0; rx.found = 0;
  const list = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  for (const file of list) {
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { say(file.name + ': ' + tx('kein Bild', 'not an image')); continue; }
    const canvas = document.createElement('canvas'), k = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * k); canvas.height = Math.round(bitmap.height * k);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
    if (feed(ctx.getImageData(0, 0, canvas.width, canvas.height))) { await finish(); return; }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  say(statusText(rx.receiver.status()) + ' · ' + tx('Die Fotos reichen nicht für die ganze Datei.', 'The photos are not enough for the whole file.'));
}

function receiveCard() {
  const ok = secure();
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Per Kamera empfangen', 'Receive by camera') + '</h2><p>' +
    tx('Liest die Sendefolge eines anderen Bildschirms. Blöcke können in beliebiger Reihenfolge ankommen; fehlende Rahmen sind kein Problem, es kommen einfach weitere.',
      'Reads the send stream of another screen. Blocks may arrive in any order; missing frames do not matter, more simply follow.') + '</p></div><div class="config-content">' +
    (ok ? '' : '<p class="note note--warn">' + tx('Diese Seite ist kein sicherer Kontext (https oder localhost), die Kamera ist gesperrt. Auf GitHub Pages oder lokal geht sie.',
      'This page is not a secure context (https or localhost), so the camera is blocked. It works on GitHub Pages or locally.') + '</p>') +
    '<div class="sig-bar">' + actionButton(tx('Kamera starten', 'Start camera'), 'sig-rx', '', 'button primary', '', ' id="sig-rx-go"' + (ok ? '' : ' disabled')) +
    '<label class="button sig-file">' + esc(tx('Fotos der Folge laden …', 'Load photos of the stream …')) + '<input type="file" id="sig-rx-photos" accept="image/*" multiple hidden></label></div>' +
    '<div class="sig-stage sig-video"><video id="sig-rx-video" playsinline muted></video></div>' +
    '<div class="sig-progress" aria-hidden="true"><span id="sig-rx-bar"></span></div><p class="sig-note" id="sig-rx-state">' + esc(lastSay || tx('Nicht gestartet.', 'Not started.')) + '</p></div></section>';
}

// Schnellstart aus der Dateiliste (Knopf „Kamera“ neben „Dateien öffnen“): Schublade zu, Tab „Signatur“, Kamera an.
async function quickCamera() {
  if (document.body.classList.contains('drawer-open')) $('drawer-close')?.click();
  if (!$('sig-rx-go')) $('tab-signatur')?.click();
  for (let k = 0; k < 40 && !$('sig-rx-go'); k++) await new Promise(resolve => setTimeout(resolve, 25));
  $('sig-rx-go')?.closest('.config-card')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  if (!rx.running) await startCamera();
}

registerActions({ 'sig-rx': () => startCamera(), 'sig-camera': () => quickCamera() });
document.addEventListener('change', event => {
  if (event.target.id !== 'sig-rx-photos') return;
  const files = [...event.target.files]; event.target.value = '';
  if (files.length) readPhotos(files);
});

export { receiveCard, stopCamera };
