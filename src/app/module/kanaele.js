// module/kanaele – Tab „Kanäle“: Steckverbinder-Messung auf einen Blick. Automatisch einrichten, Kanaltabelle (Durchgang, Rückfluss,
// Wandlung) und Übersprech-Matrix (NEXT/FEXT) mit lesbaren Namen und den Farben der Pinansicht. Die Zuordnung selbst bleibt im Tab Connector.
import { channels, curveKeys, traceStyle } from '../analyse/kanaele.js';
import { rememberCurves } from '../analyse/kurven.js';
import { $, actionButton, esc, insertHtml, toast } from '../basis/dom.js';
import { action, registerActions, registerView } from '../basis/erweiterung.js';
import { hz } from '../basis/format.js';
import { tx } from '../basis/sprache.js';
import { MAX_TRACES, state } from '../basis/zustand.js';
import { setTab } from '../oberflaeche/rahmen.js';

const ui = { xt: 'next', side: 0 };
const span = text => '<span data-no-i18n>' + esc(text) + '</span>';
const dot = css => '<i class="kan-dot" style="--pc:' + css + '"></i>';

// Messwert |S| in dB: Antwort ← Anregung (Mixed-Mode-Schlüssel wie „D5“, „C5“) bei Frequenzindex fi
function level(fi, response, stimulus) {
  const net = state.network, modes = state.layout.mmModes, s = net?.mm?.[fi];
  const i = modes.findIndex(m => m.key === response), j = modes.findIndex(m => m.key === stimulus);
  if (!s || i < 0 || j < 0) return NaN;
  const k = 2 * (i * modes.length + j);
  return 20 * Math.log10(Math.max(Math.hypot(s[k], s[k + 1]), 1e-12));
}
const fmt = v => Number.isFinite(v) ? v.toFixed(1) : '–';
const heat = v => !Number.isFinite(v) ? '' : v >= -40 ? ' is-hot' : v >= -50 ? ' is-warm' : '';

function openCurves(keys) {
  state.basis = 'mm';
  state.sKeys.mm = keys.slice(0, MAX_TRACES);
  state.sKeys.mm.forEach(key => state.hiddenTraces.delete('s:mm:' + key));
  state.sFormat = 'db';
  rememberCurves();
  if (keys.length > MAX_TRACES) toast(tx('Die ersten ' + MAX_TRACES + ' Kurven wurden gewählt.', 'The first ' + MAX_TRACES + ' curves were chosen.'));
  setTab('s');
}

// Gibt es genau ein Durchgangs-Profil für die Portzahl der Datei?
function matchingProfiles() {
  return [...Connector.PROFILES, ...Connector.customProfiles()].filter(p => p.measurement.kind === 'thru' && Connector.portCount(p) === state.dataset.n);
}

function setupCard() {
  const found = matchingProfiles();
  if (found.length !== 1) {
    return '<section class="config-card"><div class="config-head"><h2>' + tx('Kanäle', 'Channels') + '</h2><p>' + tx('Für diese Datei (' + state.dataset.n + ' Ports) gibt es kein eindeutiges Steckverbinder-Profil. Im Tab Connector lässt sich ein Profil oder eine Port-Map wählen.',
      'There is no single built-in connector profile for this file (' + state.dataset.n + ' ports). A profile or port map can be chosen in the Connector tab.') + '</p></div><div class="config-content">' +
      actionButton(tx('Zum Tab Connector', 'Go to the Connector tab'), 'kan-connector', '', 'button') + '</div></section>';
  }
  const p = found[0];
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Steckverbinder einrichten', 'Set up the connector') + '</h2><p>' + tx('Die Datei hat ', 'This file has ') + state.dataset.n +
    tx(' Ports und passt zu ', ' ports and fits ', ) + span(Connector.text(p, 'name', tx('de', 'en'))) + '. ' +
    tx('Die Zuordnung wird aus den Portnamen und den Messdaten erkannt, danach stehen Kanäle, Übersprechen und lesbare Kurvennamen bereit.',
      'The assignment is detected from the port names and the data; then channels, crosstalk and readable curve names are available.') + '</p></div><div class="config-content">' +
    actionButton(tx('Automatisch einrichten', 'Set up automatically'), 'kan-auto', '', 'button primary') + actionButton(tx('Zuordnung selbst prüfen', 'Check the assignment myself'), 'kan-connector', '', 'button') + '</div></section>';
}

function overview(I, fi) {
  const fs = state.dataset.freq, cn = state.connector;
  const [s1, s2] = I.sides, label = s => I.sideLabel[s];
  const rows = I.pairs.map(x => {
    const a = x.sides[s1], b = x.sides[s2], cells = [
      [level(fi, 'D' + b, 'D' + a), curveKeys('il', [x.id], 'both')],
      [level(fi, 'D' + a, 'D' + a), curveKeys('rl', [x.id], s1)],
      [level(fi, 'D' + b, 'D' + b), curveKeys('rl', [x.id], s2)],
      [level(fi, 'C' + b, 'D' + a), curveKeys('mc', [x.id], 'both')]
    ];
    return '<tr><th scope="row">' + dot(x.css) + span(x.label) + ' <small class="kan-pins">' + span(x.pins) + '</small></th>' +
      cells.map(([v, keys]) => '<td><button type="button" class="kan-val" data-action="kan-open" data-value="' + esc(keys.join(',')) + '" title="' + esc(tx('Kurve anzeigen', 'Show curve')) + '">' + fmt(v) + ' dB</button></td>').join('') +
      '<td>' + actionButton(tx('Alle vier', 'All four'), 'kan-open', [...curveKeys('il', [x.id]), ...curveKeys('rl', [x.id]), ...curveKeys('mc', [x.id])].join(','), 'quiet-button') + '</td></tr>';
  }).join('');
  const status = cn.detection?.candidates?.find(c => c.id === cn.candidate);
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Kanäle im Überblick', 'Channels at a glance') + '</h2><p>' + span(Connector.text(I.profile, 'family', tx('de', 'en'))) + ' · ' +
    tx(state.dataset.n + ' Ports = ' + I.profile.contacts.length + ' Kontakte × 2 Seiten', state.dataset.n + ' ports = ' + I.profile.contacts.length + ' contacts × 2 sides') + ' · ' +
    hz(fs[0]) + ' – ' + hz(fs.at(-1)) + ' · ' + fs.length + ' ' + tx('Punkte', 'points') + (status ? ' · ' + tx('Zuordnung: ', 'assignment: ') + span(Connector.CATEGORY[status.category]) : '') +
    ' <button type="button" class="quiet-button" data-action="kan-connector">' + tx('Zuordnung prüfen', 'Check assignment') + '</button></p></div><div class="config-content">' +
    '<div class="kan-freq"><label for="kan-freq">' + tx('Frequenz', 'Frequency') + '</label><input type="range" id="kan-freq" min="0" max="' + (fs.length - 1) + '" value="' + fi + '" aria-label="' + tx('Frequenz der Tabellen', 'Frequency of the tables') + '"><output>' + hz(fs[fi]) + '</output>' +
    '<small>' + tx('Gleicher Marker wie im Tab S-Parameter (M1).', 'Same marker as in the S-parameter tab (M1).') + '</small></div>' +
    '<div class="table-scroll"><table class="kan-table"><thead><tr><th scope="col">' + tx('Kanal', 'Channel') + '</th><th scope="col">' + tx('Einfügedämpfung', 'Insertion loss') + '<small>' + span(label(s1) + ' → ' + label(s2)) + '</small></th>' +
    '<th scope="col">' + tx('Rückfluss', 'Return loss') + '<small>' + span(label(s1)) + '</small></th><th scope="col">' + tx('Rückfluss', 'Return loss') + '<small>' + span(label(s2)) + '</small></th>' +
    '<th scope="col">' + tx('Diff → Gleichtakt', 'Diff → common mode') + '<small>' + span(label(s1) + ' → ' + label(s2)) + '</small></th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    '<p class="kan-note">' + tx('Klick auf einen Wert zeigt die Kurve im Tab S-Parameter, mit dem Namen und der Farbe des Kanals.', 'Click a value to show its curve in the S-parameter tab, named and coloured by channel.') + '</p></div></section>';
}

function crosstalk(I, fi) {
  const near = ui.xt === 'next', side = I.sides.includes(ui.side) ? ui.side : I.sides[0], other = side === I.sides[0] ? I.sides[1] : I.sides[0];
  let worst = null;
  const rows = I.pairs.map(a => '<tr><th scope="row">' + dot(a.css) + span(a.label) + '</th>' + I.pairs.map(v => {
    if (v.id === a.id) return '<td class="kan-self">–</td>';
    const from = a.sides[side], to = v.sides[near ? side : other], val = level(fi, 'D' + to, 'D' + from);
    if (Number.isFinite(val) && (!worst || val > worst.val)) worst = { val, a, v };
    const keys = curveKeys(near ? 'next' : 'fext', [a.id], side).filter(key => key === 'D' + to + ':D' + from);
    return '<td><button type="button" class="kan-cell' + heat(val) + '" data-action="kan-open" data-value="' + esc(keys.join(',')) + '" title="' +
      esc((near ? 'NEXT ' : 'FEXT ') + a.label + ' → ' + v.label + ' · ' + fmt(val) + ' dB') + '">' + (Number.isFinite(val) ? Math.round(val) : '–') + '</button></td>';
  }).join('') + '</tr>').join('');
  const seg = (items, action, current) => items.map(([id, text]) => actionButton(text, action, String(id), 'kan-btn', '', ' aria-pressed="' + (String(id) === String(current)) + '"')).join('');
  const style = worst && traceStyle(state.layout.mmModes.find(m => m.key === 'D' + worst.v.sides[near ? side : other]), state.layout.mmModes.find(m => m.key === 'D' + worst.a.sides[side]));
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Übersprechen zwischen den Kanälen', 'Crosstalk between the channels') + '</h2><p>' +
    tx('Zeile = Störer (sendet), Spalte = Opfer (empfängt). Werte in dB bei ', 'Row = aggressor (drives), column = victim (receives). Values in dB at ') + hz(state.dataset.freq[fi]) + '.</p></div><div class="config-content">' +
    '<div class="kan-bar"><div class="kan-seg">' + seg([['next', 'NEXT'], ['fext', 'FEXT']], 'kan-xt', ui.xt) + '</div><span class="kan-sub">' + tx('Seite', 'Side') + '</span><div class="kan-seg">' +
    seg(I.sides.map(s => [s, I.sideLabel[s]]), 'kan-xt-side', side) + '</div></div>' +
    '<div class="table-scroll"><table class="kan-matrix"><thead><tr><th></th>' + I.pairs.map(v => '<th scope="col">' + dot(v.css) + span(v.label) + '</th>').join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
    (worst ? '<p class="kan-note">' + tx('Stärkste Kopplung: ', 'Strongest coupling: ') + '<strong>' + span(style ? style.name : '') + '</strong> · ' + fmt(worst.val) + ' dB. ' +
      tx('Farbstufen sind nur Orientierung (rot ab −40 dB, gelb ab −50 dB), keine Grenzwerte.', 'Colour steps are only a guide (red from −40 dB, yellow from −50 dB), not limits.') + '</p>' : '') +
    '<div class="kan-bar">' + actionButton(tx('Weitere Kurven wählen', 'Choose more curves'), 'kan-more', '', 'button') + '</div></div></section>';
}

function renderKanaele() {
  const box = $('kanaele-panel');
  if (!box || state.tab !== 'kanaele') return;
  const cn = state.connector, I = channels();
  if (!I) {
    const pending = cn?.channels?.length && (state.busy || !state.network);
    insertHtml(box, pending ? '<section class="config-card"><div class="config-head"><h2>' + tx('Kanäle', 'Channels') + '</h2><p class="busy-note">' + tx('Wird berechnet …', 'Calculating …') + '</p></div></section>' : setupCard());
    return;
  }
  if (!state.network || state.busy) { insertHtml(box, '<section class="config-card"><div class="config-head"><h2>' + tx('Kanäle', 'Channels') + '</h2><p class="busy-note">' + tx('Wird berechnet …', 'Calculating …') + '</p></div></section>'); return; }
  const fs = state.dataset.freq, fi = Number.isInteger(state.markers[0]) && state.markers[0] < fs.length ? state.markers[0] : Math.floor(fs.length / 2);
  insertHtml(box, overview(I, fi) + crosstalk(I, fi));
}

registerActions({
  'kan-auto': () => { action('cn-auto')?.(); renderKanaele(); },
  'kan-connector': () => setTab('connector'),
  'kan-open': value => { const keys = String(value).split(',').filter(Boolean); if (keys.length) openCurves(keys); },
  'kan-xt': value => { ui.xt = value; renderKanaele(); },
  'kan-xt-side': value => { ui.side = Number(value); renderKanaele(); },
  'kan-more': () => { setTab('s'); action('matrix')?.(); },
});
document.addEventListener('input', event => {
  if (event.target.id !== 'kan-freq') return;
  state.markers[0] = Number(event.target.value);
  state.activeMarker = 0;
  renderKanaele();
  $('kan-freq')?.focus({ preventScroll: true });
});

registerView({ id: 'kanaele', title: 'Kanäle', short: 'Kan', after: 's', group: 'analyse', panel: 'kanaele-panel', render: renderKanaele,
  hint: 'Steckverbinder: Kanäle, Einfügedämpfung, Rückfluss, NEXT und FEXT auf einen Blick',
  context: () => tx('Steckverbinder · Kanäle, Durchgang, Übersprechen', 'Connector · channels, transmission, crosstalk'),
  iconPath: 'M4 7h16M4 12h16M4 17h16M8 4v6M16 9v6M11 14v6' });

export { renderKanaele };
