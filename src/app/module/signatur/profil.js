// module/signatur/profil – Porteinstellungen der offenen Messung für Signatur-Dateien und den optischen Strom mitgeben.
// Das Profil hat dasselbe Format wie „Profil in der Datei speichern“ (Portpaare, Abschlüsse, Referenz, Ansicht, Marker);
// beim Einlesen schreibt der Import es als Profilblock in die Touchstone-Datei, der Analyzer wendet es beim Öffnen an.
import { $, esc } from '../../basis/dom.js';
import { tx } from '../../basis/sprache.js';
import { state } from '../../basis/zustand.js';
import { applyProfile } from '../../dateien/signatur-import.js';

const opt = { on: true };

// Profil der gerade geöffneten Messung, sonst null (andere Sitzungsdatei, Demo, noch keine Portzuordnung).
function profileOf(item) {
  const d = state.dataset;
  if (!d || d.demo || !item || item.dataset !== d || !state.config?.pairs || !Array.isArray(state.config.loads)) return null;
  const fs = d.freq;
  return JSON.parse(JSON.stringify({
    name: state.profile?.name || '', pairs: state.config.pairs, loads: state.config.loads, ref: state.config.ref,
    tab: ['ports', 'connector', 'signatur'].includes(state.tab) ? 's' : state.tab, basis: state.basis, sFormat: state.sFormat, sKeys: state.sKeys,
    markers: state.markers.filter(i => i !== null).map(i => fs[i])
  }));
}

// Wert für die Option „settings“ des Kerns.
function settingsFor(item) {
  const profile = opt.on ? profileOf(item) : null;
  return profile ? { profile } : null;
}

// Originaldatei mit Profilblock (für Messpaket und optische Übertragung der Originaldatei).
function withProfile(bytes, item) {
  const s = settingsFor(item);
  if (!s) return bytes;
  try { return applyProfile(bytes, s.profile); } catch { return bytes; }
}

const summary = item => {
  const p = profileOf(item);
  if (!p) return tx('Für diese Datei liegen keine Porteinstellungen vor.', 'There are no port settings for this file.');
  const loads = p.loads.filter(l => l.type !== 'active').length;
  return tx(p.pairs.length + (p.pairs.length === 1 ? ' Portpaar' : ' Portpaare') + ', ' + loads + (loads === 1 ? ' Abschluss' : ' Abschlüsse'),
    p.pairs.length + (p.pairs.length === 1 ? ' port pair' : ' port pairs') + ', ' + loads + (loads === 1 ? ' termination' : ' terminations'));
};

function checkbox(item) {
  return '<p class="sig-note"><label><input type="checkbox" id="sig-profile"' + (opt.on ? ' checked' : '') + '> ' +
    tx('Porteinstellungen und Ansicht mitgeben', 'Include port settings and view') + '</label> · <span id="sig-profile-sum" data-no-i18n>' + esc(summary(item)) + '</span><br>' +
    tx('Portpaare, Abschlüsse, Impedanzen, Referenz, Ansicht und Marker gehen in SBZ, Bild, Klang und den optischen Strom ein. Beim Einlesen fügt der Analyzer sie als Profilblock in die Datei ein und wendet sie an; die Messwerte bleiben unverändert.',
      'Port pairs, terminations, impedances, reference, view and markers go into SBZ, image, sound and the optical stream. On reading, the analyzer adds them to the file as a profile block and applies them; the measured values stay unchanged.') + '</p>';
}

// Die Karte wird nicht bei jeder Änderung neu gebaut; die Angabe zu den Portpaaren zieht beim Zeichnen nach.
function refreshProfileNote(item) {
  const el = $('sig-profile-sum');
  if (el) el.textContent = summary(item);
}

document.addEventListener('change', event => {
  if (event.target.id === 'sig-profile') opt.on = event.target.checked;
});

export { settingsFor, profileOf, withProfile, checkbox, refreshProfileNote };
