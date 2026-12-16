// module/signatur/empfang – Empfangen: Kamera (oder Fotos einer Sendefolge) lesen, Blöcke sammeln, fertige Datei in den Import geben.
import { expandFiles } from '../../dateien/quellen.js';
import { ingest } from '../../dateien/import.js';
import { $, actionButton, esc, toast } from '../../basis/dom.js';
import { registerActions } from '../../basis/erweiterung.js';
import { tx } from '../../basis/sprache.js';

const rx = { receiver: null, stream: null, running: false, canvas: null, last: null, frames: 0, found: 0, t0: 0, rank0: 0, hi: false, grid: 0, cap: 1280 };
const secure = () => window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
// Letzter Status bleibt erhalten, auch wenn der Tab nach dem Import neu aufgebaut wird.
let lastSay = '';
const say = text => { lastSay = text; for (const id of ['sig-rx-state', 'sig-cam-state']) { const el = $(id); if (el) el.textContent = text; } };

// Kamera als Vollbild-Fenster im Vordergrund (über Tab, Schublade und Menüs); schließt mit ×, Esc oder der Zurück-Taste.
function overlay() {
  let el = $('sig-cam');
  if (el) return el;
  el = document.createElement('div');
  Object.assign(el, { id: 'sig-cam', className: 'sig-cam', hidden: true });
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', tx('Per Kamera empfangen', 'Receive by camera'));
  el.innerHTML = '<div class="sig-cam-head"><strong>' + esc(tx('Per Kamera empfangen', 'Receive by camera')) + '</strong>' +
    '<button type="button" class="sig-cam-close" data-action="sig-cam-close" title="' + esc(tx('Kamera schließen', 'Close camera')) + '" aria-label="' + esc(tx('Kamera schließen', 'Close camera')) + '"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button></div>' +
    '<div class="sig-cam-view"><video id="sig-cam-video" playsinline muted></video><span class="sig-cam-aim" aria-hidden="true"></span>' +
    '<div class="sig-cam-hud" id="sig-cam-hud"><div class="sig-cam-hud-top"><b id="sig-cam-pct">0 %</b><span id="sig-cam-dot" class="sig-cam-dot" aria-hidden="true"></span><span id="sig-cam-blocks">' + esc(tx('Suche Sendebild …', 'Looking for send image …')) + '</span></div>' +
    '<div class="sig-progress sig-cam-hudbar" aria-hidden="true"><span id="sig-cam-hudbar"></span></div>' +
    '<div class="sig-cam-hud-row" id="sig-cam-frames"></div><div class="sig-cam-hud-row" id="sig-cam-rest"></div></div></div>' +
    '<div class="sig-cam-foot"><div class="sig-progress" aria-hidden="true"><span id="sig-cam-bar"></span></div><p id="sig-cam-state">' + esc(tx('Kamera startet …', 'Camera starting …')) + '</p>' +
    '<p class="sig-cam-tip">' + esc(tx('Sendebild ganz ins Bild nehmen und ruhig halten. Reihenfolge und verpasste Rahmen sind egal.', 'Keep the whole send image in view and hold still. Order and missed frames do not matter.')) + '</p></div>';
  document.body.append(el);
  return el;
}

function statusText(s) {
  if (!s) return '';
  const part = s.K ? tx(s.rank + ' von ' + s.K + ' Blöcken', s.rank + ' of ' + s.K + ' blocks') : tx('noch kein Rahmen erkannt', 'no frame recognised yet');
  return part + ' · ' + tx(s.read + ' von ' + s.frames + ' Rahmen gelesen', s.read + ' of ' + s.frames + ' frames read');
}
function bar(s) {
  const w = (s?.K ? Math.min(100, Math.round(100 * s.rank / s.K)) : 0) + '%';
  for (const id of ['sig-rx-bar', 'sig-cam-bar']) { const el = $(id); if (el) el.style.width = w; }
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
const mm = sec => sec < 60 ? Math.round(sec) + ' s' : Math.floor(sec / 60) + ':' + String(Math.round(sec % 60)).padStart(2, '0') + ' min';
const kb = n => n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : (n / 1024).toFixed(1) + ' kB';
const setText = (id, text) => { const el = $(id); if (el) el.textContent = text; };
// Fortschritt groß oben im Kamerabild: Prozent, Blöcke, gesehene und gelesene Bilder, Restzeit. Wird bei jedem Bild erneuert, auch wenn es nicht lesbar war.
function hud(s, r) {
  const pct = s.K ? Math.min(100, Math.floor(100 * s.rank / s.K)) : 0, now = performance.now();
  if (s.rank > 0 && !rx.t0) { rx.t0 = now; rx.rank0 = s.rank; }
  setText('sig-cam-pct', pct + ' %');
  setText('sig-cam-blocks', s.K ? tx(s.rank + ' von ' + s.K + ' Blöcken', s.rank + ' of ' + s.K + ' blocks') + (s.flen ? ' · ' + kb(s.flen) : '') + (rx.grid ? ' · ' + rx.grid + ' × ' + rx.grid : '')
    : tx('Suche Sendebild …', 'Looking for send image …'));
  const el = $('sig-cam-hudbar'); if (el) el.style.width = pct + '%';
  const dot = $('sig-cam-dot'); if (dot) dot.dataset.ok = r.ok ? '1' : '0';
  setText('sig-cam-frames', tx(s.frames + ' Bilder gesehen · ' + s.read + ' gelesen', s.frames + ' images seen · ' + s.read + ' read') + (s.frames ? ' (' + Math.round(100 * s.read / s.frames) + ' %)' : '') +
    (r.ok ? '' : ' · ' + tx('letztes nicht lesbar: ', 'last unreadable: ') + (r.why || '?')));
  const done = s.rank - rx.rank0, sec = (now - rx.t0) / 1000;
  setText('sig-cam-rest', s.K && done > 0 && sec > 1 ? tx('Rest etwa ', 'About ') + mm(1.1 * (s.K - s.rank) * sec / done) + tx(' (geschätzt aus dem bisherigen Tempo)', ' left (estimated from the pace so far)') + (rx.res ? ' · ' + rx.res : '')
    : (rx.res || ''));
}
// Große Raster (128, 256) brauchen mehr Kamerapixel: Kamera auf 4K stellen und das Bild nicht mehr auf 1280 px verkleinern.
async function upscale(mode) {
  const grid = SBCore.sbo.MODES[mode]?.[0] || 0; rx.grid = grid;
  if (grid <= 64 || rx.hi || !rx.stream) return;
  rx.hi = true; rx.cap = 3840;
  const track = rx.stream.getVideoTracks()[0];
  try { await track.applyConstraints({ width: { ideal: 3840 }, height: { ideal: 2160 } }); } catch { /* Kamera bleibt bei ihrer Auflösung */ }
  const st = track.getSettings?.() || {};
  rx.res = tx('Kamera ', 'Camera ') + (st.width || '?') + ' × ' + (st.height || '?');
}

function feed(image) {
  const r = rx.receiver.feed(image.data, image.width, image.height), s = rx.receiver.status();
  rx.frames++; if (r.ok) rx.found++;
  if (r.ok && r.mode !== undefined) upscale(r.mode);
  hud(s, r);
  say(statusText(s) + (r.ok ? '' : ' · ' + tx('Rahmen nicht lesbar (' + (r.why || '?') + ')', 'frame not readable (' + (r.why || '?') + ')')));
  bar(s);
  return rx.receiver.done();
}

async function loop() {
  const video = $('sig-cam-video');
  while (rx.running && video) {
    if (video.readyState >= 2 && video.videoWidth) {
      const w = video.videoWidth, h = video.videoHeight, k = Math.min(1, rx.cap / Math.max(w, h));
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
  const box = overlay();
  box.hidden = false; document.body.classList.add('sig-cam-open'); bar(null);
  try { history.pushState({ ...(history.state || {}), sigCam: true }, ''); } catch { /* ohne Verlauf: nur × und Esc */ }
  box.querySelector('.sig-cam-close').focus();
  try {
    rx.receiver = SBCore.sbo.receiver(); Object.assign(rx, { frames: 0, found: 0, t0: 0, rank0: 0, hi: false, grid: 0, cap: 1280, res: '' }); hud(rx.receiver.status(), { ok: true });
    rx.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    if (box.hidden) { rx.stream.getTracks().forEach(track => track.stop()); rx.stream = null; return; }   // schon wieder geschlossen
    const video = $('sig-cam-video');
    video.srcObject = rx.stream; await video.play();
    rx.running = true; const go = $('sig-rx-go'); if (go) go.textContent = tx('Kamera aus', 'Camera off');
    say(tx('Kamera läuft. Das Sendebild vollständig ins Bild nehmen, ruhig halten.', 'Camera running. Keep the whole send image in view and hold still.'));
    loop();
  } catch (error) { toast(tx('Kamera nicht verfügbar: ', 'Camera not available: ') + error.message); await stopCamera(); }
}
async function stopCamera() {
  const box = $('sig-cam'), open = box && !box.hidden;
  rx.running = false;
  rx.stream?.getTracks().forEach(track => track.stop()); rx.stream = null;
  const video = $('sig-cam-video'); if (video) video.srcObject = null;
  if (box) box.hidden = true;
  document.body.classList.remove('sig-cam-open');
  const go = $('sig-rx-go'); if (go) go.textContent = tx('Kamera starten', 'Start camera');
  if (open && history.state?.sigCam) history.back();   // Eintrag fürs Zurück wieder entfernen
}
window.addEventListener('popstate', () => { if ($('sig-cam') && !$('sig-cam').hidden) stopCamera(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && $('sig-cam') && !$('sig-cam').hidden) { event.preventDefault(); stopCamera(); } });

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
    '<div class="sig-progress" aria-hidden="true"><span id="sig-rx-bar"></span></div><p class="sig-note" id="sig-rx-state">' + esc(lastSay || tx('Nicht gestartet.', 'Not started.')) + '</p></div></section>';
}

// Schnellstart aus der Dateiliste (Knopf „Kamera“ neben „Dateien öffnen“): Schublade zu, Kamera als Vollbild im Vordergrund.
async function quickCamera() {
  if (document.body.classList.contains('drawer-open')) { $('drawer-close')?.click(); await new Promise(resolve => setTimeout(resolve, 250)); }
  if (!rx.running && ($('sig-cam')?.hidden ?? true)) await startCamera();
}

registerActions({ 'sig-rx': () => startCamera(), 'sig-camera': () => quickCamera(), 'sig-cam-close': () => stopCamera() });
document.addEventListener('change', event => {
  if (event.target.id !== 'sig-rx-photos') return;
  const files = [...event.target.files]; event.target.value = '';
  if (files.length) readPhotos(files);
});

export { receiveCard, stopCamera };
