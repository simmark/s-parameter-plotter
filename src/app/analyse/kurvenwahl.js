// analyse/kurvenwahl – Kurvenmatrix: Kurven gezielt auswählen.
import { renderAnalysis } from './darstellung.js';
import { KINDS, channels, curveKeys, modeName } from './kanaele.js';
import { currentModes, deviceType, modeLabel, rememberCurves, traceKey, traceLabel } from './kurven.js';
import { $, actionButton, esc, insertHtml, openDialog, pressed, toast } from '../basis/dom.js';
import { registerActions } from '../basis/erweiterung.js';
import { MODE_COLOR, traceFamily } from '../basis/farben.js';
import { tx } from '../basis/sprache.js';
import { MAX_TRACES, state } from '../basis/zustand.js';

function renderMatrix() {
  const modes = currentModes();
  const modalCount = modes.filter(mode => mode.type !== 'P').length;
  const selected = state.sKeys[state.basis];
  const blockStart = i => i > 0 && modes[i].type !== modes[i - 1].type ? ' class="block-start"' : '';
  const familyName = {
    dd: 'Differential → Differential', cc: 'Gleichtakt → Gleichtakt',
    dc: 'Konversion Gleichtakt → Differential (Störfestigkeit)', cd: 'Konversion Differential → Gleichtakt (Abstrahlung)',
    p: 'mit Einzelport', se: 'Single Ended'
  };
  const I = state.basis === 'mm' ? channels() : null;
  const tag = mode => {
    const name = I && modeName(mode);
    return '<span class="mode-tag" style="--c:' + MODE_COLOR[mode.type] + '">' + esc(mode.key) + '</span>' +
      (name ? '<small class="mode-sub" style="--pc:' + name.css + '" title="' + esc(name.title) + '">' + esc(name.label + ' · ' + name.side) + '</small>' : '');
  };
  const cells = modes.map((row, i) => '<tr' + blockStart(i) + '><th scope="row" title="' + esc(modeLabel(row)) + '">' + tag(row) + '</th>' +
    modes.map((col, j) => {
      const key = traceKey(row, col), label = traceLabel(row, col), family = traceFamily(row, col);
      return '<td' + blockStart(j) + '><button class="matrix-cell fam-' + family + (i === j ? ' is-reflection' : '') + '" type="button" id="matrix-' + i + '-' + j +
        '" data-action="select-curve" data-value="' + esc(key) + '"' + pressed(selected.includes(key)) +
        ' title="' + esc(row.key + ' ← ' + col.key + ' · ' + familyName[family] + (i === j ? ' · Reflexion' : ' · Transmission')) + '">' +
        esc(label) + '</button></td>';
    }).join('') + '</tr>').join('');
  const legend = state.basis === 'mm'
    ? '<div class="mode-legend matrix-legend"><span><i style="--c:var(--mode-d)"></i>DD Differential</span><span><i style="--c:var(--mode-c)"></i>CC Gleichtakt</span>' +
      '<span><i style="--c:var(--mode-dc)"></i>Sdc C→D · Störfestigkeit</span><span><i style="--c:var(--mode-cd)"></i>Scd D→C · Abstrahlung</span>' + (modes.some(m => m.type === 'P') ? '<span><i style="--c:var(--mode-p)"></i>Einzelport</span>' : '') +
      '<span>Zeile = Antwort · Spalte = Anregung · Diagonale = Reflexion</span></div>' : '';
  const content = $('matrix-content');
  const previous = content.querySelector('.matrix-scroll');
  const position = previous ? [previous.scrollLeft, previous.scrollTop] : [0, 0];
  const expertOpen = content.querySelector('.kan-expert')?.open;
  const matrix = '<div class="matrix-actions">' +
    actionButton('Standard', 'curve-preset', 'default') + (['cmc', 'lan'].includes(deviceType()) && state.basis === 'mm' ? actionButton('Erweitert', 'curve-preset', 'ext') : '') + actionButton('Übertragung', 'curve-preset', 'through') +
    actionButton('Reflexion', 'curve-preset', 'reflect') +
    (state.basis === 'mm' ? actionButton('Modenkonversion', 'curve-preset', 'convert') : '') +
    (modes.length ** 2 <= MAX_TRACES ? actionButton('Alle ' + modes.length ** 2, 'curve-preset', 'all') : '') +
    (modalCount === 4 && modes.length > 4 ? actionButton('16 Mixed Mode', 'curve-preset', 'modal-all') : '') +
    actionButton('Leeren', 'curve-preset', 'clear') + '</div>' + legend + '<div class="matrix-scroll">' +
    '<table class="matrix-table"><thead><tr><th scope="col">↓ / →</th>' +
    modes.map((mode, j) => '<th scope="col"' + blockStart(j) + ' title="' + esc(modeLabel(mode)) + '">' + tag(mode) + '</th>').join('') +
    '</tr></thead><tbody>' + cells + '</tbody></table></div>';
  const meta = '<p class="matrix-meta">' + selected.length + ' / ' + MAX_TRACES + ' ' + tx('Kurven ausgewählt', 'curves selected') + '</p>';
  // Zuordnung übernommen: erst nach Messgröße und Kanal wählen, die Matrix steht darunter als Expertenansicht
  insertHtml(content, I ? kindPanel(I) + '<details class="kan-expert"><summary>' + tx('Alle Matrixelemente (Expertenansicht)', 'All matrix elements (expert view)') + '</summary>' + matrix + '</details>' + meta : matrix + meta);
  const expert = content.querySelector('.kan-expert');
  if (expert && expertOpen) expert.open = true;
  content.querySelector('.matrix-scroll').scrollTo(...position);
}


// Auswahl nach Messgröße, Kanal und Seite (nur mit übernommener Connector-Zuordnung)
const pick = { kind: 'il', pairs: null, side: 'both' };
function kindPanel(I) {
  if (!pick.pairs) { const group = I.profile.pairs.find(x => x.id === I.pairs[0].id)?.group; pick.pairs = new Set(I.pairs.filter(x => I.profile.pairs.find(y => y.id === x.id)?.group === group).map(x => x.id)); }
  const keys = curveKeys(pick.kind, [...pick.pairs], pick.side);
  const kindButtons = KINDS.map(([id, de, en]) => actionButton(tx(de, en), 'kan-kind', id, 'kan-btn', '', pressed(pick.kind === id))).join('');
  const chips = I.pairs.map(x => '<button type="button" class="kan-ch" style="--pc:' + x.css + '" data-action="kan-pair" data-value="' + esc(x.id) + '"' + pressed(pick.pairs.has(x.id)) + ' title="' + esc(x.name) + ' · ' + esc(x.pins) + '"><i></i>' + esc(x.label) + ' <small>' + esc(x.pins) + '</small></button>').join('');
  const sides = [['both', tx('Beide', 'Both')], ...I.sides.map(s => [String(s), I.sideLabel[s]])];
  const seg = sides.map(([id, text]) => actionButton(text, 'kan-side', id, 'kan-btn', '', pressed(String(pick.side) === id))).join('');
  const hint = { il: tx('Von der gewählten Seite zur anderen.', 'From the chosen side to the other.'), mc: tx('Von der gewählten Seite zur anderen.', 'From the chosen side to the other.'),
    next: tx('Gewählte Kanäle stören, Opfer sind alle anderen Kanäle auf derselben Seite.', 'Chosen channels are the aggressors, all other channels on the same side are the victims.'),
    fext: tx('Gewählte Kanäle stören, Opfer sind alle anderen Kanäle auf der Gegenseite.', 'Chosen channels are the aggressors, all other channels on the opposite side are the victims.'), rl: '' }[pick.kind];
  return '<div class="kan-pick"><p class="kan-lbl">' + tx('1 · Was willst du sehen?', '1 · What do you want to see?') + '</p><div class="kan-row">' + kindButtons + '</div>' +
    '<p class="kan-lbl">' + (['next', 'fext'].includes(pick.kind) ? tx('2 · Störer wählen', '2 · Choose aggressors') : tx('2 · Kanäle', '2 · Channels')) + '</p><div class="kan-row">' + chips +
    actionButton(tx('Alle', 'All'), 'kan-pairs', 'all', 'quiet-button') + actionButton(tx('Keine', 'None'), 'kan-pairs', 'none', 'quiet-button') + '</div>' +
    '<p class="kan-lbl">' + tx('3 · Seite', '3 · Side') + '</p><div class="kan-row">' + seg + '</div>' + (hint ? '<p class="kan-hint">' + hint + '</p>' : '') +
    '<p class="kan-count">' + keys.length + ' ' + tx(keys.length === 1 ? 'Kurve' : 'Kurven', keys.length === 1 ? 'curve' : 'curves') + (keys.length > MAX_TRACES ? ' · ' + tx('die ersten ', 'the first ') + MAX_TRACES + tx(' werden gezeigt', ' are shown') : '') + '</p></div>';
}
// Wählt die Kurven der Auswahl; ersetzt die bisherige Kurvenauswahl der Mixed-Mode-Ansicht
function applyPick() {
  const I = channels();
  if (!I) return;
  state.basis = 'mm';
  const keys = curveKeys(pick.kind, [...(pick.pairs || [])], pick.side).slice(0, MAX_TRACES);
  state.sKeys.mm = keys;
  keys.forEach(key => state.hiddenTraces.delete('s:mm:' + key));
  rememberCurves();
  renderMatrix();
  renderAnalysis();
}

function pickCurves() {
  renderMatrix();
  openDialog('matrix-dialog');
}

function selectCurve(key) {
  const selected = state.sKeys[state.basis];
  if (selected.includes(key)) {
    state.sKeys[state.basis] = selected.filter(entry => entry !== key);
  } else if (selected.length < MAX_TRACES) {
    selected.push(key);
    state.hiddenTraces.delete('s:' + state.basis + ':' + key);
  } else {
    toast('Es sind bereits ' + MAX_TRACES + ' Kurven ausgewählt.');
    return;
  }
  rememberCurves();
  renderMatrix();
  renderAnalysis();
}

registerActions({
  matrix: pickCurves,
  'select-curve': selectCurve,
  'kan-kind': value => { pick.kind = value; if (['next', 'fext'].includes(value) && pick.side === 'both') pick.side = channels()?.sides[0] ?? 'both'; applyPick(); },
  'kan-pair': value => { const set = pick.pairs || new Set(); if (!set.delete(value)) set.add(value); pick.pairs = set; applyPick(); },
  'kan-pairs': value => { pick.pairs = value === 'all' ? new Set((channels()?.pairs || []).map(x => x.id)) : new Set(); applyPick(); },
  'kan-side': value => { pick.side = value === 'both' ? 'both' : Number(value); applyPick(); },
});

export { renderMatrix };
