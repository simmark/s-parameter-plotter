// module/signatur/fingerabdruck – Fingerabdruck: je Parameter ein Farbstreifen (Farbe = Phase, Helligkeit = Betrag).
import { palette } from './welle.js';

// Zeichnet den Fingerabdruck mit Namensspalte in canvas. opts: { strip, labels, floor }. Gibt die Zeilennamen zurück.
function drawFingerprint(canvas, meas, setup, opts = {}) {
  const wrap = canvas.parentElement, CW = Math.max(120, Math.floor(wrap.clientWidth || canvas.clientWidth || 300));
  const D = Math.max(1, Math.round(window.devicePixelRatio || 1)), labels = opts.labels !== false, Lm = labels ? 58 : 0;
  const plotW = Math.max(60, CW - Lm - 4);
  const fp = SBCore.fingerprint(meas, { width: plotW, strip: opts.strip || 8, pairs: setup.pairs, domain: setup.domain, floorDb: opts.floor });
  const off = document.createElement('canvas');
  off.width = fp.w; off.height = fp.h;
  off.getContext('2d').putImageData(new ImageData(fp.data, fp.w, fp.h), 0, 0);
  canvas.width = CW * D; canvas.height = fp.h * D; canvas.style.height = fp.h + 'px';
  const ctx = canvas.getContext('2d'), P = palette();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off, 0, 0, fp.w, fp.h, Lm * D, 0, fp.w * D, fp.h * D);
  if (labels) {
    ctx.fillStyle = P.muted; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const row = fp.strip + fp.gap, size = Math.min(11, Math.max(8, row - 1));
    ctx.font = size * D + 'px "IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace';
    fp.names.forEach((name, i) => ctx.fillText(name, (Lm - 6) * D, (i * row + fp.strip / 2) * D));
  }
  return fp.names;
}

export { drawFingerprint };
