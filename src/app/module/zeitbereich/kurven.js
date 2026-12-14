// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// module/zeitbereich/kurven – Woher die Kurven des Zeitbereichs kommen: geöffnete Datei oder andere Dateien der Sitzung.
// spec = 'mm|D1:D1' (geöffnete Datei) oder 'f:<Dateiname>|mm|D1:D1' (andere Datei; gerechnet wie im Vergleich, mit ihrem
// eigenen Profil oder dem der geöffneten Datei bei gleicher Portzahl). Jede Kurve kann verschoben, gespiegelt und ausgeblendet werden.
import { traceLabel } from '../../analyse/kurven.js';
import { action } from '../../basis/erweiterung.js';
import { state } from '../../basis/zustand.js';
import { FILE_COLORS, FILE_DASH, compareCache, session, sessionItem } from '../../dateien/sitzung.js';

const SPEC = /^(?:f:([^|]{1,240})\|)?(mm|se)\|(\w+):(\w+)$/;
const parseSpec = spec => { const m = SPEC.exec(String(spec)); return m ? { file: m[1] ? decodeURIComponent(m[1]) : null, basis: m[2], rk: m[3], ck: m[4] } : null; };
const fileSpec = (name, basis, key) => 'f:' + encodeURIComponent(name) + '|' + basis + '|' + key;
const requested = new Set();

// Network context of a curve: { ctx: { dataset, layout, network }, name, own } or { pending } / { error }.
function contextOf(file) {
  const own = { ctx: { dataset: state.dataset, layout: state.network?.layout ?? state.layout, network: state.network }, name: state.dataset?.name, own: true };
  if (!file) return own;
  const item = session.items.find(i => i.name === file);
  if (!item) return { error: 'missing' };
  if (item.id === session.current) return own;
  const cached = compareCache.get(item.id);
  if (cached?.ctx) return { ctx: cached.ctx, name: item.name, own: false, id: item.id };
  if (cached && !cached.ctx) return { error: 'failed' };
  // not computed yet: join the comparison (the same machinery as in the S tab), the panel redraws when it is ready
  if (!state.compare.ids.includes(item.id) && !requested.has(item.id)) { requested.add(item.id); action('session-compare')?.(item.id); }
  return { pending: true, name: item.name };
}

function tdCurve(spec) {
  const p = parseSpec(spec);
  if (!p) return null;
  const c = contextOf(p.file);
  if (!c.ctx) return c.pending ? { pending: true, spec, label: c.name } : c.error ? { error: c.error, spec, label: p.file } : null;
  const net = c.ctx.network, layout = net?.layout ?? c.ctx.layout;
  if (!net || !layout) return { pending: true, spec, label: c.name };
  const modes = p.basis === 'mm' ? layout.mmModes : layout.seModes, mats = p.basis === 'mm' ? net.mm : net.se;
  const n = modes.length, i = modes.findIndex(m => m.key === p.rk), j = modes.findIndex(m => m.key === p.ck);
  if (i < 0 || j < 0 || !mats) return { error: 'mode', spec, label: (p.file ? p.file + ' · ' : '') + p.rk + ':' + p.ck };
  const label = traceLabel(modes[i], modes[j]);
  return { values: mats.map(s => s ? [s[2 * (i * n + j)], s[2 * (i * n + j) + 1]] : null), freq: c.ctx.dataset.freq, row: modes[i], col: modes[j], ref: modes[i].ref ?? 50,
    label: p.file && !c.own ? shortName(c.name) + ' · ' + label : label, file: p.file && !c.own ? c.name : null, spec, basis: p.basis, ctx: c.ctx };
}
const shortName = name => String(name || '').replace(/\.s\d+p$/i, '').slice(0, 40);

// The reflection at the other end: the reflection mode with the strongest low-frequency transmission from `key`.
function oppositeOf(spec) {
  const p = parseSpec(spec), c = p && contextOf(p.file);
  if (!c?.ctx?.network || p.rk !== p.ck) return null;
  const net = c.ctx.network, layout = net.layout, modes = p.basis === 'mm' ? layout.mmModes : layout.seModes, mats = p.basis === 'mm' ? net.mm : net.se;
  const n = modes.length, j = modes.findIndex(m => m.key === p.rk);
  if (j < 0) return null;
  const type = modes[j].type;
  let best = null, score = -1;
  const pts = mats.slice(0, Math.max(3, Math.floor(mats.length / 10))).filter(Boolean);
  modes.forEach((m, i) => {
    if (i === j || m.type !== type) return;
    const s = pts.reduce((a, x) => a + Math.hypot(x[2 * (i * n + j)], x[2 * (i * n + j) + 1]), 0) / Math.max(1, pts.length);
    if (s > score) { score = s; best = m; }
  });
  return best && score > 0.05 ? { spec: (p.file ? 'f:' + encodeURIComponent(p.file) + '|' : '') + p.basis + '|' + best.key + ':' + best.key, thru: (p.file ? 'f:' + encodeURIComponent(p.file) + '|' : '') + p.basis + '|' + best.key + ':' + p.rk } : null;
}

// Files of the session that can be overlaid (all but the open one), with their state.
function otherFiles() {
  return session.items.filter(i => i.id !== session.current).slice(0, 200).map(i => ({ name: i.name, id: i.id, ready: !!compareCache.get(i.id)?.ctx, failed: compareCache.get(i.id) && !compareCache.get(i.id).ctx }));
}

// Files that the file list compares with the open one (⟨A⟩): the same letters and colours as the buttons in the list ("+" → B, C, …).
// The Zeitbereich shows the same curve of each of them, so list and chart always agree.
function compareFiles() {
  return state.compare.ids.filter(id => id !== session.current).map((id, k) => {
    const item = sessionItem(id), cached = compareCache.get(id);
    return item ? { id, name: item.name, letter: 'BCDEFGH'[k] || '?', color: FILE_COLORS[k % FILE_COLORS.length], dash: FILE_DASH[k % FILE_DASH.length], failed: !!cached && !cached.ctx, ready: !!cached?.ctx } : null;
  }).filter(Boolean);
}
// Colour of ⟨A⟩ (the open file): that of its button in the list; without a compared file the plain ink colour of the theme.
function colorA() {
  try {
    const button = document.querySelector('.session-row.is-current .session-compare[aria-pressed="true"]');
    const own = button && getComputedStyle(button).backgroundColor;
    if (own && own !== 'rgba(0, 0, 0, 0)') return own;
    const dark = document.documentElement.dataset.theme === 'dark';
    return getComputedStyle(document.documentElement).getPropertyValue(dark ? '--select' : '--ink').trim() || '#2b2a27';
  } catch { return '#2b2a27'; }
}

export { parseSpec, fileSpec, tdCurve, oppositeOf, otherFiles, shortName, compareFiles, colorA };
