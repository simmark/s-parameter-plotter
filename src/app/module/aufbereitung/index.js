// module/aufbereitung – Tab „Aufbereiten“: Rauschen der Messung schätzen, nahe der Messgrenze glätten, Messpunkte reduzieren.
// Rechnen macht der Kern Prep (js/kerne/aufbereitung-core.js). Ergebnisse sind immer neue Sitzungsdateien, das Original bleibt
// unverändert. © 2026 Simon Mark · SIMONLATION. Alle Rechte vorbehalten.
import { $, actionButton, esc, insertHtml, toast } from '../../basis/dom.js';
import { registerActions, registerHook, registerView, slot } from '../../basis/erweiterung.js';
import { hz } from '../../basis/format.js';
import { tx } from '../../basis/sprache.js';
import { state } from '../../basis/zustand.js';
import { importFile, session, sessionItem } from '../../dateien/sitzung.js';
import { drawCompare } from './vorschau.js';

const ui = { key: '', domain: 'se', target: 30, maxN: 33, tolDb: -46, floor: 'auto', smooth: null, reduce: null, noise: null, show: '', busy: false };
const code = text => '<span data-no-i18n>' + esc(text) + '</span>';
const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString(tx('de-DE', 'en-US'));
const kB = bytes => num(bytes / 1024, 1) + ' kB';
const select = (id, now, items) => '<select id="' + id + '">' + items.map(([v, de, en]) => '<option value="' + v + '"' + (String(v) === String(now) ? ' selected' : '') + '>' + esc(tx(de, en)) + '</option>').join('') + '</select>';

// Messung der Sitzung als Netz für den Kern (Rechenstand der App: Single-Ended, physische Bezugsimpedanzen).
function network() {
  const d = state.dataset;
  if (!d || d.demo || !d.samples?.length) return null;
  return { name: d.name, n: d.n, refs: Array.from(d.refs || Array(d.n).fill(50)), freq: Float64Array.from(d.freq), samples: d.samples.map(s => Float64Array.from(s)) };
}
const pairsNow = () => (state.config?.pairs || []).map(p => [p.p, p.q]).filter(([a, b]) => a !== b && a >= 0 && b >= 0);
const pairsLabel = pairs => pairs.map(([a, b]) => (a + 1) + '-' + (b + 1)).join(', ');
const stem = name => String(name || 'Messung').replace(/\.s\d+p$/i, '');
const ext = net => '.s' + net.n + 'p';

async function sha256(item) {
  try { const buf = await (await item.getFile()).arrayBuffer(), h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); } catch { return 'unbekannt'; }
}

function noiseSummary(net) {
  const rows = Prep.traces(net).map(t => {
    const nz = Prep.noise(net.freq, t), sig = Array.from(nz.sigma).sort((a, b) => a - b), med = sig[sig.length >> 1];
    let worst = Infinity; for (let p = 0; p < nz.level.length; p++) worst = Math.min(worst, nz.level[p] / Math.max(nz.sigma[p], 1e-18));
    return { name: t.name, floorDb: Prep.dbOf(med), snrMinDb: Prep.dbOf(worst) };
  });
  const floors = rows.map(r => r.floorDb).sort((a, b) => a - b);
  return { rows, floorDb: floors[floors.length >> 1], low: rows.filter(r => r.snrMinDb < 20).sort((a, b) => a.snrMinDb - b.snrMinDb) };
}
const floorValue = () => ui.floor === 'auto' ? Math.round((ui.noise?.floorDb ?? -90) + 6) : Number(ui.floor);

/* ---------- Karten ---------- */
function headCard(net) {
  const f = net.freq, n = ui.noise;
  const low = n.low.slice(0, 8).map(r => code(r.name) + ' ' + num(r.snrMinDb, 0) + ' dB').join(' · ');
  return '<section class="config-card"><div class="config-head"><h2>' + tx('Messung aufbereiten', 'Prepare measurement') + '</h2><p>' + code(net.name) + ' · ' + net.n + tx(' Ports', ' ports') + ' · ' +
    hz(f[0]) + ' – ' + hz(f[f.length - 1]) + ' · ' + f.length + ' ' + tx('Punkte', 'points') + '</p></div><div class="config-content">' +
    '<p class="sig-note">' + tx('Geschätztes Messrauschen (Median über alle Kurven): ', 'Estimated measurement noise (median over all traces): ') + '<strong data-no-i18n>' + num(n.floorDb, 1) + ' dB</strong>. ' +
    (n.low.length ? tx('Kurven mit Stellen unter 20 dB Rauschabstand: ', 'Traces with spots below 20 dB SNR: ') + low + (n.low.length > 8 ? ' …' : '')
      : tx('Alle Kurven liegen überall mindestens 20 dB über dem Rauschen; Glätten ändert hier kaum etwas.', 'All traces stay at least 20 dB above the noise; smoothing changes little here.')) + '</p>' +
    '<p class="sig-note">' + tx('Die Schätzung nimmt an, dass das Rauschen von Punkt zu Punkt unabhängig ist und die wahre Kurve über wenige Punkte glatt verläuft. Mixed-Mode-Kurven (z. B. Modenumwandlung) zeigt der Bereich Mixed Mode unten.', 'The estimate assumes noise independent from point to point and a true curve that is smooth over a few points. Mixed-mode traces (e.g. mode conversion) are covered by the Mixed Mode option below.') + '</p></div></section>';
}

function smoothCard() {
  const pairs = pairsNow(), r = ui.smooth;
  let html = '<section class="config-card"><div class="config-head"><h2>' + tx('Glätten nahe der Messgrenze', 'Smooth near the measurement limit') + '</h2><p>' +
    tx('Wie eine kleinere ZF-Bandbreite: Wo der Rauschabstand klein ist, werden Nachbarpunkte komplex gemittelt. Starke Werte bleiben unverändert.', 'Like a smaller IF bandwidth: where the SNR is low, neighbouring points are averaged as complex values. Strong values stay unchanged.') + '</p></div><div class="config-content"><div class="sig-bar">' +
    '<label>' + tx('Bereich', 'Domain') + ' ' + select('prep-domain', ui.domain, [['se', 'Single Ended', 'Single ended']].concat(pairs.length ? [['mm', 'Mixed Mode (Paare ' + pairsLabel(pairs) + ')', 'Mixed mode (pairs ' + pairsLabel(pairs) + ')']] : [])) + '</label>' +
    '<label>' + tx('Ziel-Rauschabstand', 'Target SNR') + ' ' + select('prep-target', ui.target, [[20, '20 dB', '20 dB'], [30, '30 dB', '30 dB'], [40, '40 dB', '40 dB']]) + '</label>' +
    '<label>' + tx('Höchstens mitteln', 'Average at most') + ' ' + select('prep-maxn', ui.maxN, [[9, '9 Punkte', '9 points'], [17, '17 Punkte', '17 points'], [33, '33 Punkte', '33 points'], [65, '65 Punkte', '65 points']]) + '</label>' +
    actionButton(tx('Vorschau rechnen', 'Compute preview'), 'prep-smooth', '', 'button primary') + '</div>' +
    (!pairs.length ? '<p class="sig-note">' + tx('Mixed Mode wird angeboten, sobald im Tab „Ports & Lasten“ Portpaare gesetzt sind.', 'Mixed mode is offered once port pairs are set in the “Ports & loads” tab.') + '</p>' : '');
  if (r) {
    const changed = r.report.filter(x => x.changed).sort((a, b) => b.changed - a.changed);
    html += '<p class="sig-note" id="prep-smooth-sum">' + (changed.length
      ? tx('Geändert: ' + r.total + ' von ' + r.values + ' Werten in ' + changed.length + ' Kurven.', 'Changed: ' + r.total + ' of ' + r.values + ' values in ' + changed.length + ' traces.')
      : tx('Nichts geändert: Keine Kurve liegt nahe genug am Rauschen.', 'Nothing changed: no trace is close enough to the noise.')) + '</p>';
    if (changed.length) {
      html += '<div class="prep-table"><table><thead><tr><th>' + tx('Kurve', 'Trace') + '</th><th>' + tx('Punkte geglättet', 'Points smoothed') + '</th><th>' + tx('Rauschen', 'Noise') + '</th><th>' + tx('Rauschen danach (Schätzung)', 'Noise after (estimate)') + '</th></tr></thead><tbody>' +
        changed.slice(0, 12).map(x => '<tr data-prep-show="' + esc(x.name) + '"' + (x.name === ui.show ? ' class="on"' : '') + '><td>' + code(x.name) + '</td><td>' + x.changed + '</td><td>' + num(x.floorDb, 1) + ' dB</td><td>' + num(x.floorDb - x.gainDb, 1) + ' dB</td></tr>').join('') +
        '</tbody></table></div><canvas id="prep-plot" class="prep-plot" aria-label="' + esc(tx('Vorschau: Original grau, geglättet farbig', 'Preview: original grey, smoothed coloured')) + '"></canvas>' +
        '<p class="sig-note">' + tx('Zeile antippen zeigt die Kurve. Grau: Messung, farbig: geglättet.', 'Tap a row to show the trace. Grey: measurement, coloured: smoothed.') + '</p>' +
        actionButton(tx('Als neue Datei übernehmen', 'Save as new file'), 'prep-smooth-save', '', 'button primary');
    }
  }
  return html + '<p class="sig-note">' + tx('Grenze: Glätten ersetzt keine Messung mit kleinerer Bandbreite oder mehr Mittelungen. Es hilft nur, wenn sich die wahre Kurve über das Fenster kaum ändert; schmale Resonanzen nahe am Rauschen werden flacher. Systematische Fehler (Übersprechen der Messplätze, Kalibrierung) bleiben.', 'Limit: smoothing does not replace a measurement with smaller bandwidth or more averaging. It only helps where the true curve hardly changes over the window; narrow resonances near the noise get flatter. Systematic errors (crosstalk of the test set, calibration) remain.') + '</p></div></section>';
}

function reduceCard(net) {
  const r = ui.reduce;
  let html = '<section class="config-card"><div class="config-head"><h2>' + tx('Messpunkte reduzieren', 'Reduce points') + '</h2><p>' +
    tx('Behält nur so viele Frequenzpunkte, dass die übrigen sich bis auf die Grenze zurückrechnen lassen (über dB und Phase). Geprüft wird an allen Originalpunkten.', 'Keeps only as many frequency points as needed so that all others can be recomputed within the limit (via dB and phase). Checked at every original point.') + '</p></div><div class="config-content"><div class="sig-bar">' +
    '<label>' + tx('Genauigkeit', 'Accuracy') + ' ' + select('prep-tol', ui.tolDb, [[-60, '0,1 % (0,009 dB · 0,06°)', '0.1 % (0.009 dB · 0.06°)'], [-46, '0,5 % (0,04 dB · 0,29°)', '0.5 % (0.04 dB · 0.29°)'], [-40, '1 % (0,09 dB · 0,57°)', '1 % (0.09 dB · 0.57°)']]) + '</label>' +
    '<label>' + tx('Messgrenze', 'Measurement limit') + ' ' + select('prep-floor', ui.floor, [['auto', 'Rauschen + 6 dB (' + num(floorValue(), 0) + ' dB)', 'Noise + 6 dB (' + num(floorValue(), 0) + ' dB)'], [-100, '−100 dB', '−100 dB'], [-90, '−90 dB', '−90 dB'], [-80, '−80 dB', '−80 dB']]) + '</label>' +
    actionButton(tx('Berechnen', 'Compute'), 'prep-reduce', '', 'button primary') + '</div>';
  if (r) {
    html += '<p class="sig-note" id="prep-reduce-sum">' + tx(net.freq.length + ' → ' + r.net.freq.length + ' Punkte, Datei etwa ' + kB(r.before) + ' → ' + kB(r.after) + '. ', net.freq.length + ' → ' + r.net.freq.length + ' points, file about ' + kB(r.before) + ' → ' + kB(r.after) + '. ') +
      (r.check.ok ? tx('Prüfung an allen ' + net.freq.length + ' Originalpunkten bestanden, größter Fehler ' + num(100 * r.check.worst, 0) + ' % der Grenze.', 'Check at all ' + net.freq.length + ' original points passed, largest error ' + num(100 * r.check.worst, 0) + ' % of the limit.')
        : tx('Prüfung nicht bestanden (größter Fehler ' + num(100 * r.check.worst, 0) + ' % der Grenze) – bitte nicht übernehmen.', 'Check failed (largest error ' + num(100 * r.check.worst, 0) + ' % of the limit) – please do not use.')) + '</p>' +
      (r.check.ok ? actionButton(tx('Als neue Datei übernehmen', 'Save as new file'), 'prep-reduce-save', '', 'button primary') : '');
  }
  return html + '<p class="sig-note">' + tx('Werte unter der Messgrenze dürfen um bis zu diese Grenze abweichen (sie sind ohnehin Rauschen). Andere Programme interpolieren zwischen den Punkten eventuell anders (z. B. linear in Real/Imaginär); dann ist der Fehler dort größer. Je Kurve eigene Stützpunkte, Speichern als NEXF-Teil und das Mitteln mehrerer Messungen gibt es in der Pro-Version.', 'Values below the measurement limit may deviate by up to that limit (they are noise anyway). Other programs may interpolate differently between points (e.g. linear in real/imaginary); the error there is then larger. Per-trace knots, saving as an NEXF part and averaging several measurements are in the Pro version.') + '</p></div></section>';
}

/* ---------- Ablauf ---------- */
function page() {
  const box = $('aufbereitung-panel'), net = ui.net;
  insertHtml(box, headCard(net) + smoothCard() + reduceCard(net) + slot('prep-extra'));
  paintPreview();
}
function paintPreview() {
  const cv = $('prep-plot'), r = ui.smooth;
  if (!cv || !r) return;
  const name = ui.show || r.report.filter(x => x.changed).sort((a, b) => b.changed - a.changed)[0]?.name;
  const t = r.report.find(x => x.name === name); if (!t) return;
  ui.show = name;
  drawCompare(cv, ui.net.freq, r.before(t), r.after(t), name);
}
const busy = text => { const box = $('aufbereitung-panel'); insertHtml(box, '<section class="config-card"><div class="config-content"><p class="busy-note">' + esc(text) + '</p></div></section>'); };
const later = () => new Promise(resolve => setTimeout(resolve, 20));

function renderAufbereitung() {
  const box = $('aufbereitung-panel');
  if (!box || state.tab !== 'aufbereitung') return;
  const item = sessionItem(session.current), net = network();
  if (!item || !net || !/\.s\d+p$/i.test(item.name)) {
    ui.key = ''; insertHtml(box, '<section class="config-card"><div class="config-content"><p class="sig-note">' + tx('Öffne eine Messung (.sNp). Aufbereitet wird die geöffnete Datei; das Ergebnis kommt als neue Datei in die Sitzung.', 'Open a measurement (.sNp). The open file is prepared; the result is added to the session as a new file.') + '</p></div></section>');
    return;
  }
  const key = item.id + '|' + item.name + '|' + net.freq.length + '|' + JSON.stringify(state.config?.pairs || []);
  if (key === ui.key && $('prep-domain')) return;
  if (key.split('|').slice(0, 3).join('|') !== ui.key.split('|').slice(0, 3).join('|')) { ui.smooth = null; ui.reduce = null; ui.show = ''; ui.domain = 'se'; }
  if (ui.domain === 'mm' && !pairsNow().length) ui.domain = 'se';
  ui.key = key; ui.item = item; ui.net = net; ui.noise = noiseSummary(net);
  page();
}

async function runSmooth() {
  if (ui.busy) return; ui.busy = true;
  busy(tx('Glätte …', 'Smoothing …')); await later();
  try {
    const net = ui.net, pairs = ui.domain === 'mm' ? pairsNow() : null;
    const res = Prep.smooth(net, { targetDb: ui.target, maxN: ui.maxN, pairs });
    const work = pairs ? Prep.toMixed(net, pairs).net : net, after = pairs ? Prep.toMixed(res.net, pairs).net : res.net;
    const pick = (n, x) => { const t = Prep.trace(n, x.i, x.j); return t; };
    ui.smooth = { ...res, total: res.report.reduce((a, x) => a + x.changed, 0), values: net.freq.length * net.n * net.n, pairs,
      before: x => pick(work, x), after: x => pick(after, x) };
    ui.show = '';
  } catch (error) { toast(error.message); }
  ui.busy = false; page();
}
async function runReduce() {
  if (ui.busy) return; ui.busy = true;
  busy(tx('Reduziere …', 'Reducing …')); await later();
  try {
    const net = ui.net, floorDb = floorValue(), r = Prep.reduceCommon(net, { tolDb: ui.tolDb, floorDb });
    const size = n => Prep.toTouchstone(n, []).length;
    ui.reduce = { ...r, floorDb, before: size(net), after: size(r.net) };
  } catch (error) { toast(error.message); }
  ui.busy = false; page();
}

async function saveNew(kind) {
  const net = ui.net, item = ui.item, hash = await sha256(item), when = new Date().toISOString().slice(0, 10);
  const head = ['SIMONLATION S-Parameter Analyzer · Aufbereitung ' + Prep.VERSION + ' · ' + when, 'Quelle: ' + item.name + ' (SHA-256 ' + hash + ')'];
  let out, name;
  if (kind === 'smooth') {
    const r = ui.smooth; out = r.net; name = stem(item.name) + '_geglaettet' + ext(net);
    head.push('Vorgang: Glaetten nahe der Messgrenze, Bereich ' + (r.pairs ? 'Mixed Mode (Paare ' + pairsLabel(r.pairs) + ')' : 'Single Ended') + ', Ziel-Rauschabstand ' + ui.target + ' dB, hoechstens ' + ui.maxN + ' Punkte gemittelt',
      'Verfahren: lokale komplexe Parabel (Tricube-Gewichte) nach Entdrehen um die Laufzeit; Werte mit Rauschabstand ab 40 dB unveraendert (bitgleich)',
      'Geaendert: ' + r.total + ' von ' + r.values + ' Werten', ...r.report.filter(x => x.changed).slice(0, 40).map(x => '  ' + x.name + ': ' + x.changed + ' Punkte, Rauschen ' + num(x.floorDb, 1) + ' dB -> etwa ' + num(x.floorDb - x.gainDb, 1) + ' dB'),
      'Pruefstatus: UNVERIFIED (Schaetzung, keine neue Messung)');
  } else {
    const r = ui.reduce; out = r.net; name = stem(item.name) + '_reduziert' + ext(net);
    head.push('Vorgang: Messpunkte reduziert ' + net.freq.length + ' -> ' + r.net.freq.length + ' (Originalwerte an den behaltenen Punkten unveraendert)',
      'Rueckrechnung: PCHIP ueber dB und entfaltete Phase, Achse ' + r.axis + '; Grenze: Vektorfehler <= ' + num(100 * Prep.linOf(ui.tolDb), 1) + ' % von |S| oder <= ' + r.floorDb + ' dB absolut',
      'Geprueft an allen ' + net.freq.length + ' Originalpunkten: groesster Fehler ' + num(100 * r.check.worst, 0) + ' % der Grenze', 'Pruefstatus: geprueft gegen die Quelldatei');
  }
  const text = Prep.toTouchstone({ ...out, name }, head);
  await importFile(new File([text], name, { type: 'text/plain' }));
  toast(tx('Neue Datei: ', 'New file: ') + name);
}

// Erweiterung (z. B. Pro): Zusatzkarten über den Slot „prep-extra“, Zugriff auf Messung und letzte Ergebnisse über den Hook „prep-context“.
registerHook('prep-context', () => ({ net: ui.net, item: ui.item, noise: ui.noise, smooth: ui.smooth, reduce: ui.reduce, domain: ui.domain, pairs: pairsNow(), tolDb: ui.tolDb, floorDb: floorValue(), sha256, rerender: () => page() }));

registerActions({
  'prep-smooth': () => runSmooth(), 'prep-reduce': () => runReduce(),
  'prep-smooth-save': () => saveNew('smooth').catch(error => toast(error.message)), 'prep-reduce-save': () => saveNew('reduce').catch(error => toast(error.message)),
});
document.addEventListener('change', event => {
  const t = event.target; if (!$('aufbereitung-panel')?.contains(t)) return;
  if (t.id === 'prep-domain') { ui.domain = t.value; ui.smooth = null; page(); }
  else if (t.id === 'prep-target') { ui.target = Number(t.value); ui.smooth = null; page(); }
  else if (t.id === 'prep-maxn') { ui.maxN = Number(t.value); ui.smooth = null; page(); }
  else if (t.id === 'prep-tol') { ui.tolDb = Number(t.value); ui.reduce = null; page(); }
  else if (t.id === 'prep-floor') { ui.floor = t.value === 'auto' ? 'auto' : Number(t.value); ui.reduce = null; page(); }
});
document.addEventListener('click', event => {
  const row = event.target.closest?.('[data-prep-show]'); if (!row || !$('aufbereitung-panel')?.contains(row)) return;
  ui.show = row.dataset.prepShow; document.querySelectorAll('[data-prep-show]').forEach(r => r.classList.toggle('on', r === row)); paintPreview();
});
window.addEventListener('resize', () => { if (state.tab === 'aufbereitung' && ui.smooth) paintPreview(); });

registerView({ id: 'aufbereitung', title: 'Aufbereiten', short: 'Aufb.', after: 'signatur', group: 'analyse', panel: 'aufbereitung-panel', render: renderAufbereitung,
  hint: 'Rauschen schätzen, nahe der Messgrenze glätten und Messpunkte reduzieren · Ergebnis als neue Datei',
  context: () => tx('Messung aufbereiten', 'Prepare measurement'),
  iconPath: 'M3 17c3 0 3-6 6-6s3 4 6 4 3-8 6-8' });

export { renderAufbereitung };
