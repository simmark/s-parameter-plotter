// module/signatur – Tab „Signatur“: Fingerabdruck und Wave-Signature der geöffneten Messung, Speichern als Bild/Klang,
// optisch senden und per Kamera empfangen. Der Rechenkern SBCore liest die Datei der Sitzung selbst (Kopfzeilen bleiben erhalten).
import { $, actionButton, esc, insertHtml } from '../../basis/dom.js';
import { registerActions, registerView } from '../../basis/erweiterung.js';
import { hz } from '../../basis/format.js';
import { tx } from '../../basis/sprache.js';
import { state } from '../../basis/zustand.js';
import { openItem, session } from '../../dateien/sitzung.js';
import { receiveCard } from './empfang.js';
import { drawFingerprint } from './fingerabdruck.js';
import { channelSet, current, defaultStereo, defaultTracks, isSnp, measurement, pairsText, setupOf, snpItems } from './messung.js';
import { refreshProfileNote } from './profil.js';
import { exportCard, sendCard, setSource, stopSend } from './senden.js';
import { drawWave, pointer } from './welle.js';

const ui = { view: 'stereo', floor: -80, cmode: 'phase', domain: 'mm', pairs: '', top: '', bot: '', tracks: [], loaded: null, pending: '', shell: '', token: 0, geo: null };
const VIEWS = [['stereo', 'Stereo', 'Stereo'], ['spuren', 'Spuren', 'Tracks'], ['matrix', 'Matrix', 'Matrix'], ['z', 'Impedanz', 'Impedance']];
const code = text => '<span data-no-i18n>' + esc(text) + '</span>';
const seg = (items, action, now) => items.map(([id, de, en]) => actionButton(tx(de, en), action, id, 'kan-btn', '', ' aria-pressed="' + (id === now) + '"')).join('');

setSource(() => ui.loaded ? { item: ui.loaded.item, meas: ui.loaded.meas, setup: ui.loaded.setup } : null);

function applySetup() {
  const l = ui.loaded, setup = setupOf(l.meas, ui.domain, ui.pairs);
  ui.domain = setup.domain;
  l.setup = setup; l.set = channelSet(l.meas, setup);
  ui.tracks = defaultTracks(l.set);
  [ui.top, ui.bot] = defaultStereo(l.set).concat(['', '']);
  if (!ui.top) ui.top = l.set.names[0]; if (!ui.bot) ui.bot = l.set.names[Math.min(1, l.set.names.length - 1)];
}

function fileCard() {
  const { meas, set, item } = ui.loaded, f = meas.f, canMm = SBCore.defaultPairs(meas.N).length > 0;
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Signatur dieser Messung', 'Signature of this measurement') + '</h2><p>' + code(item.name) + ' · ' + meas.N + tx(' Ports', ' ports') + ' · ' +
    hz(f[0]) + ' – ' + hz(f[f.length - 1]) + ' · ' + f.length + ' ' + tx('Punkte', 'points') + '</p></div><div class="config-content"><div class="sig-bar">' +
    '<span class="kan-sub">' + tx('Darstellung', 'Basis') + '</span><div class="kan-seg">' + actionButton('Mixed Mode', 'sig-domain', 'mm', 'kan-btn', '', ' aria-pressed="' + (ui.domain === 'mm') + '"' + (canMm ? '' : ' disabled')) +
    actionButton('Single Ended', 'sig-domain', 'se', 'kan-btn', '', ' aria-pressed="' + (ui.domain === 'se') + '"') + '</div>' +
    (canMm ? '<label>' + tx('Portpaare', 'Port pairs') + ' <input id="sig-pairs" type="text" size="12" placeholder="1-3, 2-4" value="' + esc(ui.pairs || pairsText(set.pairs)) + '" data-no-i18n></label>' : '') + '</div>' +
    '<p class="sig-note">' + tx('Fingerabdruck und Wellenform beziehen sich auf diese Darstellung. Bei Mixed Mode stehen D für Differenz, C für Gleichtakt.', 'Fingerprint and waveform follow this basis. In mixed mode D is differential and C common mode.') + '</p></div></section>';
}

function fingerprintCard() {
  // Nur die Dateien, die zum Vergleich gewählt sind („+“ in der Dateiliste), nicht die ganze Sitzung oder Bibliothek.
  const chosen = new Set((state.compare?.ids || []).map(String)), others = snpItems().filter(i => i.id !== ui.loaded.item.id && chosen.has(String(i.id))).slice(0, 12);
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Fingerabdruck', 'Fingerprint') + '</h2><p>' +
    tx('Eine Zeile je Parameter über der Frequenz: die Farbe zeigt die Phase, die Helligkeit den Betrag. Gleiche Bauteile ergeben gleiche Muster, eine Abweichung fällt auf einen Blick auf.',
      'One row per parameter over frequency: colour is the phase, brightness the magnitude. Equal parts give equal patterns; a deviation stands out at a glance.') + '</p></div><div class="config-content">' +
    '<div class="sig-wrap"><canvas id="sig-fp" aria-label="' + tx('Fingerabdruck', 'Fingerprint') + '"></canvas></div>' +
    (others.length ? '<h3 class="sig-h">' + tx('Zum Vergleich gewählt', 'Selected for comparison') + '</h3><div class="sig-thumbs">' + others.map(i =>
      '<button type="button" class="sig-thumb" data-action="sig-open" data-value="' + esc(i.id) + '" title="' + esc(tx('Datei öffnen', 'Open file')) + '"><span class="sig-tw"><canvas data-thumb="' + esc(i.id) + '"></canvas></span><span class="sig-tn" data-no-i18n>' + esc(i.name) + '</span></button>').join('') + '</div>'
      : '<p class="sig-note">' + tx('Weitere Fingerabdrücke erscheinen hier, wenn du Dateien über „+“ in der Dateiliste zum Vergleich wählst.', 'More fingerprints appear here when you select files for comparison with “+” in the file list.') + '</p>') +
    '</div></section>';
}

function waveCard() {
  const { set } = ui.loaded, opts = list => list.map(n => '<option' + (n === ui.top ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
  const tracks = ui.view === 'spuren' ? '<details class="kan-expert"><summary>' + tx('Spuren wählen', 'Choose tracks') + ' (' + ui.tracks.length + ')</summary><div class="sig-checks">' +
    set.names.map(n => '<label><input type="checkbox" data-track="' + esc(n) + '"' + (ui.tracks.includes(n) ? ' checked' : '') + '> <span data-no-i18n>' + esc(n) + '</span></label>').join('') + '</div></details>' : '';
  const stereo = ui.view === 'stereo' ? '<label>▲ <select id="sig-top">' + opts(set.names) + '</select></label><label>▼ <select id="sig-bot">' +
    set.names.map(n => '<option' + (n === ui.bot ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label>' : '';
  return '<section class="config-card"><div class="config-head"><h2>Wave-Signature</h2><p>' +
    tx('Die Messung als Wellenform, wie bei Audio: die Höhe ist der Betrag in dB, die Farbe die Phase. Mit Maus oder Finger darüberfahren zeigt die Werte.',
      'The measurement as a waveform, as in audio: height is the magnitude in dB, colour is the phase. Move the mouse or a finger over it to read values.') + '</p></div><div class="config-content">' +
    '<div class="sig-bar"><div class="kan-seg">' + seg(VIEWS, 'sig-view', ui.view) + '</div>' + stereo +
    '<label>' + tx('Boden', 'Floor') + ' <select id="sig-floor">' + [-60, -80, -100].map(v => '<option' + (v === ui.floor ? ' selected' : '') + ' value="' + v + '">' + v + ' dB</option>').join('') + '</select></label>' +
    '<div class="kan-seg">' + seg([['phase', 'Phase', 'Phase'], ['accent', 'einfarbig', 'single colour']], 'sig-color', ui.cmode) + '</div></div>' + tracks +
    '<div class="sig-wrap"><canvas id="sig-wave" aria-label="Wave-Signature"></canvas><canvas id="sig-ov" class="sig-ov"></canvas></div>' +
    '<p class="sig-read" id="sig-read" data-no-i18n>' + tx('Mit der Maus oder dem Finger über die Grafik fahren.', 'Move the mouse or a finger over the chart.') + '</p></div></section>';
}

function emptyCard(text) {
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Signatur', 'Signature') + '</h2><p>' + text + '</p></div></section>';
}

function page() {
  stopSend();   // die Kamera läuft im eigenen Vollbild-Fenster weiter
  insertHtml($('signatur-panel'), fileCard() + fingerprintCard() + waveCard() + exportCard() + sendCard() + receiveCard());
  paint();
}

function thumbs() {
  for (const canvas of document.querySelectorAll('#signatur-panel canvas[data-thumb]')) {
    const item = session.items.find(i => i.id === canvas.dataset.thumb);
    if (!item || !isSnp(item)) continue;
    measurement(item).then(meas => { if (canvas.isConnected) drawFingerprint(canvas, meas, setupOf(meas, 'mm', ''), { strip: 2, labels: false }); }).catch(() => { canvas.closest('.sig-thumb')?.classList.add('is-bad'); });
  }
}

function paint() {
  const l = ui.loaded, fp = $('sig-fp'), wave = $('sig-wave');
  if (!l || !fp || !wave) return;
  drawFingerprint(fp, l.meas, l.setup, { strip: l.set.names.length > 16 ? 8 : 12, floor: ui.floor });
  ui.geo = drawWave(wave, $('sig-ov'), { view: ui.view, set: l.set, tracks: ui.tracks, top: ui.top, bot: ui.bot, floor: ui.floor, cmode: ui.cmode });
}
const paintWave = () => { const l = ui.loaded; if (l && $('sig-wave')) ui.geo = drawWave($('sig-wave'), $('sig-ov'), { view: ui.view, set: l.set, tracks: ui.tracks, top: ui.top, bot: ui.bot, floor: ui.floor, cmode: ui.cmode }); };

function renderSignatur() {
  const box = $('signatur-panel');
  if (!box || state.tab !== 'signatur') return;
  const item = current();
  if (!item || !isSnp(item)) {
    ui.loaded = null; ui.pending = ''; ui.token++;
    const text = item ? tx('Die geöffnete Datei ist keine Touchstone-Datei (.sNp). Signatur und Wellenform gibt es nur für Messungen.', 'The open file is not a Touchstone file (.sNp). Signatures exist for measurements only.')
      : tx('Öffne eine Messung (.sNp) oder eine Signatur-Datei (.sbild.png, .sbz, .klang.wav). Empfangen per Kamera geht auch ohne offene Datei.', 'Open a measurement (.sNp) or a signature file (.sbild.png, .sbz, .klang.wav). Receiving by camera also works without an open file.');
    if (ui.shell !== text) { ui.shell = text; stopSend(); insertHtml(box, emptyCard(text) + receiveCard()); }
    return;
  }
  ui.shell = '';
  const key = item.id + '|' + item.name + '|' + (item.entryId ?? '') + '|' + (state.compare?.ids || []).join(',');
  if (ui.loaded?.key === key) { if ($('sig-wave')) { paint(); refreshProfileNote(item); } else page(); return; }
  if (ui.pending === key) return;
  ui.pending = key;
  const token = ++ui.token;
  ui.shell = '';
  insertHtml(box, emptyCard('<span class="busy-note">' + tx('Wird gelesen …', 'Reading …') + '</span>'));
  measurement(item).then(meas => {
    if (token !== ui.token) return;
    ui.pending = ''; ui.loaded = { key, item, meas }; ui.pairs = ''; ui.domain = 'mm';
    applySetup(); page(); thumbs();
  }).catch(error => { ui.pending = ''; insertHtml(box, emptyCard(esc(error.message))); });
}

function reset() { applySetup(); page(); thumbs(); }
registerActions({
  'sig-domain': value => { ui.domain = value; ui.pairs = ''; reset(); },
  'sig-view': value => { ui.view = value; page(); thumbs(); },
  'sig-color': value => { ui.cmode = value; page(); thumbs(); },
  'sig-open': value => openItem(value, { keepTab: true }),
});
document.addEventListener('change', event => {
  const t = event.target;
  if (!$('signatur-panel')?.contains(t)) return;
  if (t.id === 'sig-pairs') {
    const typed = t.value.trim();
    if (typed && !setupOf(ui.loaded.meas, ui.domain, typed).pairs.length) return;
    ui.pairs = typed; reset();
  } else if (t.id === 'sig-floor') { ui.floor = Number(t.value); paint(); }
  else if (t.id === 'sig-top') { ui.top = t.value; paintWave(); }
  else if (t.id === 'sig-bot') { ui.bot = t.value; paintWave(); }
  else if (t.dataset.track) {
    ui.tracks = ui.loaded.set.names.filter(n => n === t.dataset.track ? t.checked : ui.tracks.includes(n));
    paintWave();
  }
});
document.addEventListener('pointermove', event => {
  const ov = event.target;
  if (ov.id !== 'sig-ov' || !ui.geo) return;
  const rows = pointer(ov, ui.geo, event.clientX - ov.getBoundingClientRect().left);
  $('sig-read').textContent = rows.length ? rows.map(r => r.name === 'f' ? r.text : r.name + ' ' + r.text).join('  ·  ') : tx('Mit der Maus oder dem Finger über die Grafik fahren.', 'Move the mouse or a finger over the chart.');
});
window.addEventListener('resize', () => { if (state.tab === 'signatur' && ui.loaded && $('sig-wave')) paint(); });

registerView({ id: 'signatur', title: 'Signatur', short: 'Sig', after: 'kanaele', group: 'analyse', panel: 'signatur-panel', render: renderSignatur,
  hint: 'Fingerabdruck und Wave-Signature der Messung, als Bild oder Klang speichern, optisch senden und empfangen',
  context: () => tx('Fingerabdruck und Wave-Signature', 'Fingerprint and wave signature'),
  iconPath: 'M3 12h2l2-6 3 12 3-9 2 5 2-3h4' });

export { renderSignatur };
