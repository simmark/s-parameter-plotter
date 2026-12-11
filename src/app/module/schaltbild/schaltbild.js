// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// module/schaltbild – Tab „Schaltbild“: das Ersatzschaltbild eines SPICE-Eintrags der Sitzung, gezeichnet mit dem Netlist-Kern des
// SIMONLATION SPICE Netlist Viewers (<script id="netlist-core">, global Netlist). Nur Ansehen: Auflösen der Unterschaltungen,
// automatische Anordnung (allgemein oder Übertrager), Netz antippen zum Hervorheben, Bauteil- und Pinliste, Quelltext, Export als SVG
// und als aufgelöste Netzliste. Gerechnet wird weiter mit dem SPICE-Kern des Analyzers (S-Parameter in den anderen Tabs).
import { $, esc, insertHtml } from '../../basis/dom.js';
import { registerActions, registerChanges, registerView } from '../../basis/erweiterung.js';
import { decodeText } from '../../basis/rechnen.js';
import { tx } from '../../basis/sprache.js';
import { state } from '../../basis/zustand.js';
import { session, sessionItem } from '../../dateien/sitzung.js';
import { saveBlob } from '../../oberflaeche/export.js';

const MONO = "'IBM Plex Mono', 'DejaVu Sans Mono', ui-monospace, monospace";
const TYPE = { R: ['Widerstand', 'Resistor'], L: ['Induktivität', 'Inductor'], C: ['Kapazität', 'Capacitor'], K: ['Kopplung', 'Coupling'], X: ['Unterschaltung', 'Subcircuit'],
  V: ['Spannungsquelle', 'Voltage source'], I: ['Stromquelle', 'Current source'], E: ['VCVS', 'VCVS'], F: ['CCCS', 'CCCS'], G: ['VCCS', 'VCCS'], H: ['CCVS', 'CCVS'], T: ['Leitung', 'Line'], D: ['Diode', 'Diode'] };
const UNIT = { R: 'Ω', L: 'H', C: 'F' };
const sch = { key: '', circuit: null, layout: null, text: '', file: '', error: '', zoom: 1, arrange: 'auto', values: true, net: '', loading: false };

function currentSpice() {
  const d = state.dataset, item = sessionItem(session.current);
  return d?.spice && item ? { item, lib: d.spice.lib, sub: d.spice.sub, label: d.name } : null;
}

async function load(src) {
  const key = src.item.id + '|' + src.sub + '|' + sch.arrange + '|' + sch.values;
  if (sch.key === key && (sch.circuit || sch.error)) return;
  sch.loading = true;
  try {
    if (sch.file !== src.item.id + '|' + src.lib) { sch.text = decodeText(await (await src.item.getFile()).arrayBuffer()); sch.file = src.item.id + '|' + src.lib; }
    const lib = new Netlist.Library();
    lib.addText(src.lib, sch.text);
    const sub = [...lib.subIndex.values()].flat().find(s => s.name.toLowerCase() === String(src.sub).toLowerCase()) || src.label;
    sch.circuit = Netlist.flatten(lib, sub);
    sch.layout = Netlist.layoutCircuit(sch.circuit, { values: sch.values, expr: false, nodes: false, symbols: 'iec', digits: 4, arrange: sch.arrange });
    sch.error = '';
  } catch (error) {
    sch.circuit = null; sch.layout = null; sch.error = error.message;
  } finally { sch.key = key; sch.loading = false; }
}

function counts(c) {
  const by = {};
  for (const el of c.elements) by[el.type] = (by[el.type] || 0) + 1;
  return Object.entries(by).sort((a, b) => b[1] - a[1]).map(([t, n]) => n + ' × ' + tx(...(TYPE[t] || [t, t]))).join(' · ');
}
const valueOf = el => ['R', 'L', 'C'].includes(el.type) && Number.isFinite(el.value) ? Netlist.formatEng(el.value, UNIT[el.type], 4) : (el.valueRaw || el.model || el.subckt || '');

function renderSchematic() {
  const box = $('schematic-panel');
  if (!box || state.tab !== 'schematic') return;
  if (typeof Netlist === 'undefined') { box.innerHTML = '<p class="inline-notice">' + esc(tx('Der Netlist-Kern fehlt in dieser Fassung.', 'The netlist core is missing in this build.')) + '</p>'; return; }
  const src = currentSpice();
  if (!src) {
    insertHtml(box, '<section class="config-card"><div class="config-head"><h2>' + esc(tx('Schaltbild', 'Schematic')) + '</h2><p>' +
      esc(tx('Hier erscheint das Ersatzschaltbild eines SPICE-Modells. Öffne eine SPICE-Bibliothek (.lib, .cir, .sub, .sp, .mod) – jede eigenständige Unterschaltung wird ein Eintrag der Sitzung, gerechnet als S-Parameter und hier gezeichnet. Auch Vector-Fit-Modelle mit vielen Bauteilen.',
        'The equivalent circuit of a SPICE model appears here. Open a SPICE library (.lib, .cir, .sub, .sp, .mod) – every stand-alone subcircuit becomes a session entry, computed as S-parameters and drawn here. Vector-fit models with many elements too.')) +
      '</p></div><div class="config-content"><button type="button" class="button primary" data-action="open-file">' + esc(tx('SPICE-Datei öffnen', 'Open SPICE file')) + '</button></div></section>');
    return;
  }
  const key = src.item.id + '|' + src.sub + '|' + sch.arrange + '|' + sch.values;
  if (sch.key !== key) {
    if (!sch.loading) load(src).then(() => { if (state.tab === 'schematic') renderSchematic(); });
    insertHtml(box, '<p class="inline-notice neutral" role="status">' + esc(tx('Schaltbild wird gesetzt …', 'Laying out the schematic …')) + '</p>');
    return;
  }
  const c = sch.circuit, opt = (list, v) => list.map(([k, l]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('');
  let html = '<section class="config-card"><div class="config-head"><h2>' + esc(tx('Schaltbild', 'Schematic')) + '</h2><p>' +
    esc(tx('Ersatzschaltbild aus der SPICE-Netzliste, Unterschaltungen aufgelöst, automatisch angeordnet. Netz antippen hebt es hervor.', 'Equivalent circuit from the SPICE netlist, subcircuits flattened, arranged automatically. Tap a net to highlight it.')) + '</p></div><div class="config-content">';
  if (!c) { insertHtml(box, html + '<p class="inline-notice">' + esc(sch.error) + '</p></div></section>'); return; }
  const warn = [...(c.warnings || []), ...(sch.layout.warnings || [])].map(w => w.text || String(w));
  html += '<dl class="cn-facts" data-no-i18n><dt>' + esc(tx('Modell', 'Model')) + '</dt><dd>' + esc(c.name + ' · ' + src.lib) + '</dd><dt>Pins</dt><dd>' + esc(c.pins.map(p => p.name).join(', ')) + '</dd>' +
    '<dt>' + esc(tx('Bauteile', 'Elements')) + '</dt><dd>' + esc(c.elements.length + ' · ' + counts(c)) + '</dd>' + (c.couplings?.length ? '<dt>' + esc(tx('Kopplungen', 'Couplings')) + '</dt><dd>' + c.couplings.length + '</dd>' : '') + '</dl>' +
    (warn.length ? '<ul class="cn-issues" data-no-i18n>' + warn.slice(0, 8).map(w => '<li class="is-warn">' + esc(w) + '</li>').join('') + (warn.length > 8 ? '<li>…</li>' : '') + '</ul>' : '') +
    '<div class="sch-tools"><label class="control narrow"><span>' + esc(tx('Anordnung', 'Arrangement')) + '</span><select id="sch-arrange" data-change="sch-arrange">' + opt([['auto', tx('Automatisch', 'Automatic')], ['trafo', tx('Übertrager', 'Transformer')], ['general', tx('Allgemein', 'General')]], sch.arrange) + '</select></label>' +
    '<label class="check"><input type="checkbox" id="sch-values"' + (sch.values ? ' checked' : '') + '> ' + esc(tx('Werte', 'Values')) + '</label>' +
    '<span class="segment"><button type="button" data-action="sch-zoom" data-value="-1" aria-label="' + esc(tx('Verkleinern', 'Zoom out')) + '">−</button><button type="button" data-action="sch-zoom" data-value="0">' + esc(tx('Einpassen', 'Fit')) + '</button><button type="button" data-action="sch-zoom" data-value="1" aria-label="' + esc(tx('Vergrößern', 'Zoom in')) + '">+</button></span>' +
    '<button type="button" class="button" data-action="sch-svg">SVG</button><button type="button" class="button" data-action="sch-net">' + esc(tx('Netzliste (aufgelöst)', 'Netlist (flattened)')) + '</button></div>' +
    '<style>' + Netlist.schematicCSS(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light', MONO, '#sch-canvas') + '</style>' +
    '<div id="sch-canvas" class="sch-canvas" data-no-i18n>' + Netlist.renderSVG(sch.layout, { symbols: 'iec', interactive: true, title: tx('Schaltbild ', 'Schematic ') + c.name }) + '</div>' +
    (sch.net ? '<p class="note" data-no-i18n>' + esc(tx('Netz ', 'Net ') + sch.net) + ' · <button type="button" class="link-button" data-action="sch-net-clear">' + esc(tx('aufheben', 'clear')) + '</button></p>' : '');
  const rows = c.elements.slice(0, 400).map(el => '<tr><td class="mono">' + esc(el.short || el.name) + '</td><td>' + esc(tx(...(TYPE[el.type] || [el.type, el.type]))) + '</td><td class="mono">' +
    el.nodes.map(n => '<button type="button" class="chip-button" data-action="sch-net-pick" data-value="' + esc(n) + '">' + esc(n) + '</button>').join(' ') + '</td><td class="num">' + esc(valueOf(el)) + '</td></tr>').join('');
  html += '<details class="sch-details"><summary>' + esc(tx('Bauteile', 'Elements') + ' (' + c.elements.length + ')') + '</summary><div class="table-scroll"><table class="td-table"><thead><tr><th>' + esc(tx('Name', 'Name')) + '</th><th>' + esc(tx('Typ', 'Type')) + '</th><th>' + esc(tx('Knoten', 'Nodes')) + '</th><th>' + esc(tx('Wert', 'Value')) + '</th></tr></thead><tbody data-no-i18n>' + rows + '</tbody></table></div>' +
    (c.elements.length > 400 ? '<p class="note">' + esc(tx('Die ersten 400 von ' + c.elements.length + ' Bauteilen.', 'The first 400 of ' + c.elements.length + ' elements.')) + '</p>' : '') + '</details>' +
    '<details class="sch-details"><summary>' + esc(tx('Quelltext', 'Source text')) + '</summary><pre class="sch-source" data-no-i18n>' + esc(sch.text.length > 400000 ? sch.text.slice(0, 400000) + '\n…' : sch.text) + '</pre></details>';
  insertHtml(box, html + '</div></section>');
  applyZoom(); applyNet();
  box.querySelector('#sch-canvas')?.addEventListener('click', event => {
    const hit = event.target.closest('[data-net]');
    sch.net = hit && hit.dataset.net !== sch.net ? hit.dataset.net : '';
    renderSchematic();
  });
}
function applyZoom() {
  const svg = $('sch-canvas')?.querySelector('svg');
  if (!svg) return;
  const w = Number(svg.getAttribute('width')) || 800, box = $('sch-canvas').clientWidth || 800;
  const fit = Math.min(1.6, box / w);
  svg.style.width = Math.round(w * fit * sch.zoom) + 'px';
  svg.style.height = 'auto';
}
function applyNet() {
  if (!sch.net) return;
  const esc2 = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(sch.net) : sch.net.replace(/"/g, '\\"');
  $('sch-canvas')?.querySelectorAll('.w[data-net="' + esc2 + '"], .dot[data-net="' + esc2 + '"], .tagg[data-net="' + esc2 + '"]').forEach(n => n.classList.add('net'));
}
const fileBase = () => (sch.circuit?.name || 'Schaltbild').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');

registerActions({
  'sch-zoom': value => { const v = Number(value); sch.zoom = v === 0 ? 1 : Math.max(0.25, Math.min(6, sch.zoom * (v > 0 ? 1.25 : 0.8))); applyZoom(); },
  'sch-svg': () => {
    if (!sch.layout) return;
    const css = Netlist.schematicCSS('light', MONO);
    saveBlob(new Blob([Netlist.renderSVG(sch.layout, { symbols: 'iec', interactive: false, style: css, background: Netlist.THEMES.light.bg, title: sch.circuit.name })], { type: 'image/svg+xml' }), fileBase() + '.svg');
  },
  'sch-net': () => { if (sch.circuit) saveBlob(new Blob([Netlist.flatNetlist(sch.circuit, { file: sch.circuit.file?.name })], { type: 'text/plain' }), fileBase() + '_flat.cir'); },
  'sch-net-pick': net => { sch.net = net; renderSchematic(); $('sch-canvas')?.scrollIntoView({ block: 'nearest' }); },
  'sch-net-clear': () => { sch.net = ''; renderSchematic(); },
});
registerChanges({
  'sch-arrange': value => { sch.arrange = ['auto', 'trafo', 'general'].includes(value) ? value : 'auto'; sch.key = ''; },
});
document.addEventListener('change', event => {
  if (event.target.id !== 'sch-values') return;
  sch.values = event.target.checked; sch.key = ''; renderSchematic();
});
window.addEventListener('resize', () => { if (state.tab === 'schematic') applyZoom(); });

registerView({
  id: 'schematic', title: 'Schaltbild', short: 'ESB', after: 'cmc', panel: 'schematic-panel', render: renderSchematic,
  hint: 'Ersatzschaltbild eines SPICE-Modells (SPICE Netlist Viewer)', context: () => currentSpice() ? 'SPICE-Modell · ' + currentSpice().label : 'Ersatzschaltbild aus SPICE-Netzlisten',
  iconPath: 'M3 12h4l2-5 3 10 2-5h7M5 5v3M19 16v3',
});

export { renderSchematic };
