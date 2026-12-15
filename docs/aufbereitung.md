# Aufbereiten (Glätten, Messpunkte reduzieren, Kompaktformat)

Stand 16.12.2026 · Kern `src/js/kerne/aufbereitung-core.js` (global `Prep`, Version 0.1.0) · Tab „Aufbereiten“ `src/app/module/aufbereitung/`.
© 2026 Simon Mark · SIMONLATION. Alle Rechte vorbehalten.

## Wofür

- **Glätten nahe der Messgrenze:** Kurven, die am Rauschboden des Netzwerkanalysators liegen (Modenumwandlung, Übersprechen, Sperrbereiche), so mitteln, als hätte man dort mit kleinerer ZF-Bandbreite gemessen. Starke Werte bleiben bitgleich.
- **Messpunkte reduzieren:** Nur so viele Frequenzpunkte behalten, dass sich alle anderen innerhalb einer Grenze zurückrechnen lassen. Geprüft an allen Originalpunkten.
- **Kompaktformat** (Pro): je Kurve eigene Stützpunkte, z. B. flaches Sdd21 mit wenigen Punkten, Scc21 mit mehr.

Ergebnisse sind immer **neue Sitzungsdateien** (`<Name>_geglaettet.sNp`, `<Name>_reduziert.sNp`) mit Herkunft (Quelldatei mit SHA-256), Verfahren, Parametern und Prüfstatus im Kommentarkopf. Das Original bleibt unverändert.

## Verfahren

### Rauschen schätzen
- Je Kurve: komplexe Werte um die Laufzeit τ entdrehen (τ aus der Phase der stärkeren Hälfte der Punkte), lokale Ausgleichsparabel über ±3 Punkte (Tricube-Gewichte), Rest |S − Fit|.
- Laufender Median über 31 Punkte, Umrechnung Median → Effektivwert (Rayleigh) und Korrektur um den Hebel der Parabel.
- Annahmen: Rauschen von Punkt zu Punkt unabhängig, wahre Kurve über ±3 Punkte glatt. **Schätzung, keine Messung.**
- Synthetisch geprüft: wahres Rauschen −80,0 dB, geschätzt −80,3 dB.

### Glätten
- Je Punkt Rauschabstand SNR = |Fit| / σ. Ab 40 dB bleibt der Punkt unverändert (bitgleich). Darunter werden N ≈ (Ziel / SNR)² Nachbarn gemittelt (Ziel 20/30/40 dB, höchstens 9/17/33/65 Punkte), erst ab N ≥ 5.
- Mittelung als lokale komplexe Parabel nach Entdrehen um τ: Das entspricht einer kleineren ZF-Bandbreite, solange sich die wahre Kurve über das Fenster kaum ändert. Rauschen sinkt etwa mit √N.
- Bereich Single Ended oder **Mixed Mode** (Portpaare aus „Ports & Lasten“): S → M·S·Mᵀ (orthonormal), glätten, zurück mit Mᵀ. Hin und zurück ohne Glätten: 5,6·10⁻¹⁶.
- **Grenzen:** ersetzt keine echte Messung mit kleinerer Bandbreite oder mehr Mittelungen; schmale Resonanzen nahe am Rauschen werden flacher; systematische Fehler (Übersprechen des Messplatzes, Kalibrierung) bleiben; die Rauschangabe danach ist eine Schätzung.

### Reduzieren
- Interpolation: kubisch nach Fritsch-Carlson (PCHIP) über **dB und entfaltete Phase**, Achse logarithmisch ab einem Frequenzverhältnis von 50, sonst linear.
- Zulässiger Fehler je Punkt: Vektorfehler ≤ max(tol·|S|, Grenze). tol = 0,1 / 0,5 / 1 % (≈ 0,009 / 0,04 / 0,09 dB und 0,06 / 0,29 / 0,57°). Grenze = Messgrenze (Vorgabe: geschätztes Rauschen + 6 dB); Abweichungen darunter sind Rauschen.
- Stützstellen: Startraster, dann je Intervall der schlechteste Punkt dazu, bis überall ≤ Grenze. Zusätzlich höchstens 0,8·π Phasendrehung zwischen zwei Stützstellen, damit ein Leser der reduzierten Datei gleich entfaltet.
- Die behaltenen Punkte tragen die **Originalwerte** (nicht gerundet). Andere Programme interpolieren eventuell anders (z. B. linear in Real/Imaginär); dort ist der Fehler größer.

### Kompaktformat `simonlation.sparam-compact/1` (JSON)
```
{ schema, tool, created, name, ports, refs[], domain: 'se'|'mm', pairs: [[p,q],…]|null,
  grid: {kind:'lin'|'log', f0, f1, count} | {kind:'list', f:[…]},
  interp: {kind:'pchip-db-phase', axis:'lin'|'log'}, tol, floorDb, qDb, qDeg,
  source: {name, sha256, points},
  traces: [ {i, j, name, tau, k:[Index-Abstände], db:[ganzzahlig · qDb], deg:[ganzzahlig · qDeg], worst} ] }
```
- `k` sind Abstände der Stützstellen-Indizes im Originalraster (Delta-kodiert), `db`/`deg` gerundet auf qDb = tol·8,686/4 dB bzw. qDeg = tol·57,3/4°. Die Rundung ist in der Prüfung enthalten.
- `domain: 'mm'`: gespeichert sind Mixed-Mode-Kurven (Reihenfolge d1…dK, c1…cK, Einzelports); `Prep.expandSE` rechnet zurück.
- In NEXF gedacht als Teil `networks/<id>.spc.json` mit Prüfsumme im Manifest. **Feldnamen noch nicht gegen NEXF 0.1 abgeglichen** (Spezifikation liegt nicht im Repository).

## Gemessen an echten Würth-Messungen (Linux, Node 22)

| Datei | Punkte | Original | Gemeinsames Raster 0,5 %, Grenze −80 dB | Kompakt 0,5 %, Grenze −80 dB (gepackt) | SBZ 0,1 dB (zum Vergleich, keine feste Grenze) |
|---|---|---|---|---|---|
| WE-CMB 744821110 .s4p (1 kHz–1 GHz, log) | 801 | 319 kB | 291 Punkte | 12,4 kB (je Kurve 116–195 Stützpunkte) | 13,6 kB |
| WE-LAN 7490100161A .s6p (0,3 MHz–5 GHz) | 501 | 428 kB | 337 Punkte | 27,8 kB (74–252) | 21,7 kB |

- Mixed Mode der Drossel (Paare 1-3, 2-4), Sdd21: 182 Stützpunkte, davon **nur 10 zwischen 1 kHz und 1 MHz** (dort flach) und 110 zwischen 100 MHz und 1 GHz (Resonanzen). Modenumwandlung (Sdc, am Rauschboden) braucht roh fast alle Punkte; nach dem Glätten etwa halb so viele (gepackt 24,4 → 15,5 kB).
- Glätten der Drossel im Mixed Mode: Modenumwandlungskurven je 356–403 Punkte geglättet, Rauschen geschätzt 6–10 dB niedriger. Im Single-Ended-Bereich ändert sich bei diesen Dateien fast nichts (alle Kurven weit über dem Rauschen).
- Rechenzeit je Datei 70–300 ms.

## Tests
- `tests/aufbereitung.unit.mjs` (Kern, 22 Prüfungen, synthetisch mit bekannter Wahrheit).
- `tests/e2e/aufbereitung.mjs` (Tab, 11 Prüfungen: Rauschschätzung, Glätten im Mixed Mode gegen die Wahrheit, neue Dateien mit Herkunft, Reduzieren mit Prüfung, 320 px).

## Free und Pro
- Free (dieser Tab): Rauschen schätzen, Glätten (SE oder Mixed Mode), gemeinsames Raster reduzieren.
- Pro (Slot `prep-extra`, Hook `prep-context`): Kompaktformat speichern und öffnen, mehrere Messungen komplex mitteln. Siehe Pro-Integrationsanleitung.
