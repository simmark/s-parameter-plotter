// analyse/kanaele – Lesbare Kanalnamen, Farben und Kurvenwahl nach Messgröße aus der Connector-Zuordnung.
// Die Zuordnung liefert je Mixed-Mode-Paar (D1, D2 …) schon Kontaktpaar und Seite; hier werden daraus Namen wie
// „TX1 · Einfügedämpfung · PCB → MATE“ statt Sdd21. Ohne übernommene Zuordnung (oder bei Magnetics) bleibt alles wie bisher.
import { PAIR_COLORS } from '../basis/farben.js';
import { lang, tx } from '../basis/sprache.js';
import { state } from '../basis/zustand.js';

// Auswählbare Messgrößen in der Kurvenwahl und im Tab „Kanäle“.
const KINDS = [
  ['il', 'Durchgang', 'Transmission', 'Einfügedämpfung', 'Insertion loss'],
  ['rl', 'Reflexion', 'Reflection', 'Rückfluss', 'Return loss'],
  ['next', 'Nahnebensprechen', 'Near-end crosstalk', 'NEXT', 'NEXT'],
  ['fext', 'Fernnebensprechen', 'Far-end crosstalk', 'FEXT', 'FEXT'],
  ['mc', 'Modenwandlung', 'Mode conversion', 'Diff → Gleichtakt', 'Diff → common mode'],
];
// Linienart je Messgröße (die Farbe trägt der Kanal): durchgezogen = Durchgang, sonst gestrichelt in je eigener Art.
const DASH = { il: null, rl: [6, 4], mc: [2, 3], mc2: [2, 3], mc0: [2, 3], cc: [12, 4, 2, 4], next: [10, 3, 3, 3], fext: [14, 4], nextc: [4, 2], fextc: [4, 2], xmc: [4, 2] };
const KIND_TEXT = {
  il: ['Einfügedämpfung', 'Insertion loss'], rl: ['Rückfluss', 'Return loss'], mc: ['Diff → Gleichtakt', 'Diff → common mode'], mc2: ['Gleichtakt → Diff', 'Common mode → diff'],
  mc0: ['Wandlung am selben Port', 'Conversion at the same port'], cc: ['Gleichtakt-Durchgang', 'Common-mode transmission'], next: ['NEXT', 'NEXT'], fext: ['FEXT', 'FEXT'],
  nextc: ['NEXT Gleichtakt', 'NEXT common mode'], fextc: ['FEXT Gleichtakt', 'FEXT common mode'], xmc: ['Kopplung mit Wandlung', 'Coupling with conversion']
};
const kindText = kind => tx(...(KIND_TEXT[kind] || [kind, kind]));

// Gültige Zuordnung für die aktuelle Mixed-Mode-Konfiguration, sonst null. Nur Durchgangsmessungen (zwei Seiten) bekommen Namen.
function channels() {
  const cn = state.connector, cfg = state.config;
  if (!cn?.channels?.length || !cn.profile || !cfg?.pairs || !state.layout) return null;
  const p = Connector.profile(cn.profile);
  if (!p || p.measurement.kind !== 'thru') return null;
  for (const c of cn.channels) {
    const m = cfg.pairs.find(x => x.id === c.id);
    if (!m || m.p !== c.plus || m.q !== c.minus || !state.layout.mmModes.some(mode => mode.key === 'D' + c.id)) return null;
  }
  const en = lang() === 'en', sides = p.measurement.sides;
  const sideNames = (en && p.measurement.en?.sideNames) || p.measurement.sideNames;
  // Seitenname aus den Portnamen der Datei (…_PCB / …_MATE), wenn beide Seiten einen eigenen Zusatz haben
  const tags = sides.map(s => {
    const found = new Set(cn.channels.filter(c => c.side === s).map(c => String(state.dataset?.portNames?.[c.plus] || '').split(/[_\s|]+/).filter(Boolean).at(-1) || ''));
    return found.size === 1 && /^[A-Za-zÄÖÜäöü]{2,8}$/.test([...found][0]) ? [...found][0] : '';
  });
  const tagged = tags.every(Boolean) && tags[0] !== tags[1];
  const sideLabel = {}, sideLong = {};
  sides.forEach((s, i) => { sideLabel[s] = tagged ? tags[i] : sideNames[i]; sideLong[s] = tagged ? sideNames[i] + ' (' + tags[i] + ')' : sideNames[i]; });
  const pairs = new Map(), byMode = new Map();
  for (const c of cn.channels) {
    const k = p.pairs.findIndex(x => x.id === c.pair), pair = p.pairs[k];
    if (!pair) return null;
    const full = Connector.text(pair, 'name', lang()), numbered = /^(Paar|Pair) (\d\/\d)/.exec(full);
    const label = numbered ? numbered[0] : /^D-[AB]$/.test(pair.id) ? 'D ' + (en ? 'row ' : 'Reihe ') + pair.id.slice(2) : pair.id;
    const entry = pairs.get(c.pair) || { id: c.pair, k, label, name: full, color: PAIR_COLORS[k % PAIR_COLORS.length], css: 'var(--pair-' + (k % 8 + 1) + ', ' + PAIR_COLORS[k % PAIR_COLORS.length] + ')',
      pins: pair.plus + '/' + pair.minus, sides: {} };
    entry.sides[c.side] = c.id;
    pairs.set(c.pair, entry);
    byMode.set(c.id, { id: c.id, pair: c.pair, side: c.side, info: entry });
  }
  return { profile: p, sides, sideLabel, sideLong, pairs: [...pairs.values()].sort((a, b) => a.k - b.k), pair: id => pairs.get(id), byMode };
}

// Art der Kurve „Antwort ← Anregung“ zwischen zwei Kanälen: il, rl, next, fext, mc (D→C), mc2 (C→D), mc0, cc, nextc, fextc, xmc
function kindOf(row, col, I = channels()) {
  const a = I?.byMode.get(col.id), b = I?.byMode.get(row.id);
  if (!a || !b || !/^[DC]$/.test(row.type) || !/^[DC]$/.test(col.type)) return null;
  if (row.id === col.id) return row.type === col.type ? 'rl' : 'mc0';
  if (a.pair === b.pair) return row.type === col.type ? (row.type === 'D' ? 'il' : 'cc') : col.type === 'D' ? 'mc' : 'mc2';
  if (row.type !== col.type) return 'xmc';
  const near = a.side === b.side;
  return row.type === 'D' ? (near ? 'next' : 'fext') : (near ? 'nextc' : 'fextc');
}

// Name, Farbe und Linienart einer Kurve; null, wenn keine Zuordnung vorliegt (dann bleibt es bei Sdd21 usw.)
function traceStyle(row, col) {
  const I = channels(), kind = kindOf(row, col, I);
  if (!kind) return null;
  const a = I.byMode.get(col.id), b = I.byMode.get(row.id), A = a.info.label, B = b.info.label, sa = I.sideLabel[a.side], sb = I.sideLabel[b.side];
  const cm = row.type === 'C' ? tx(' Gleichtakt', ' common mode') : '';
  const names = {
    il: tx(A + ' · Einfügedämpfung · ' + sa + ' → ' + sb, A + ' · insertion loss · ' + sa + ' → ' + sb),
    rl: tx(A + ' · Rückfluss · ' + sa, A + ' · return loss · ' + sa),
    mc: tx(A + ' · Diff → Gleichtakt · ' + sa + ' → ' + sb, A + ' · diff → common mode · ' + sa + ' → ' + sb),
    mc2: tx(A + ' · Gleichtakt → Diff · ' + sa + ' → ' + sb, A + ' · common mode → diff · ' + sa + ' → ' + sb),
    mc0: tx(A + ' · Wandlung ' + (col.type === 'D' ? 'Diff → Gleichtakt' : 'Gleichtakt → Diff') + ' · ' + sa, A + ' · conversion ' + (col.type === 'D' ? 'diff → common mode' : 'common mode → diff') + ' · ' + sa),
    cc: tx(A + ' · Gleichtakt-Durchgang · ' + sa + ' → ' + sb, A + ' · common-mode transmission · ' + sa + ' → ' + sb),
    next: 'NEXT ' + A + ' → ' + B + ' · ' + sa,
    fext: 'FEXT ' + A + ' (' + sa + ') → ' + B + ' (' + sb + ')',
    nextc: 'NEXT' + cm + ' ' + A + ' → ' + B + ' · ' + sa,
    fextc: 'FEXT' + cm + ' ' + A + ' (' + sa + ') → ' + B + ' (' + sb + ')',
    xmc: tx('Kopplung ' + A + ' (' + col.type + ') → ' + B + ' (' + row.type + ') · ' + sa + (sa === sb ? '' : ' → ' + sb), 'Coupling ' + A + ' (' + col.type + ') → ' + B + ' (' + row.type + ') · ' + sa + (sa === sb ? '' : ' → ' + sb))
  };
  const victim = ['next', 'fext', 'nextc', 'fextc', 'xmc'].includes(kind);
  return { kind, name: names[kind], color: (victim ? b : a).info.color, dash: DASH[kind], from: a, to: b };
}

// Kurzname eines Modus für Tabellenköpfe: „TX1 · PCB“ (Differential) bzw. „TX1 GT · PCB“
function modeName(mode) {
  const I = channels(), c = I?.byMode.get(mode.id);
  if (!c || !/^[DC]$/.test(mode.type)) return null;
  return { label: c.info.label + (mode.type === 'C' ? ' ' + tx('GT', 'CM') : ''), side: I.sideLabel[c.side], color: c.info.color, css: c.info.css, title: c.info.name + ' · ' + I.sideLong[c.side] };
}

// Kurvenschlüssel („D5:D1“ = Antwort D5, Anregung D1) für Messgröße, gewählte Kanäle und Seite (‘both’ oder eine Seitennummer)
function curveKeys(kind, pairIds, side = 'both') {
  const I = channels();
  if (!I) return [];
  const [s1, s2] = I.sides, from = side === 'both' ? I.sides : [side], other = s => s === s1 ? s2 : s1, mode = (id, s) => I.pair(id)?.sides[s];
  const out = [];
  for (const id of pairIds) {
    if (!I.pair(id)) continue;
    for (const s of kind === 'il' || kind === 'mc' ? [side === 'both' ? s1 : side] : from) {
      const a = mode(id, s), b = mode(id, other(s));
      if (kind === 'rl' && a) out.push('D' + a + ':D' + a);
      if (kind === 'il' && a && b) out.push('D' + b + ':D' + a);
      if (kind === 'mc' && a && b) out.push('C' + b + ':D' + a);
      if (kind === 'next' || kind === 'fext') for (const v of I.pairs) {
        const victim = mode(v.id, kind === 'next' ? s : other(s));
        if (v.id !== id && a && victim) out.push('D' + victim + ':D' + a);
      }
    }
  }
  return out;
}

// Art und Linienart für die Legende unter der Kurvenliste: nur die Arten, die gerade vorkommen
function legendKinds(traces) {
  return [...new Set(traces.map(t => t.kind).filter(Boolean))].map(kind => ({ kind, text: kindText(kind), dash: DASH[kind] }));
}

export { KINDS, channels, kindOf, traceStyle, modeName, curveKeys, kindText, legendKinds };
