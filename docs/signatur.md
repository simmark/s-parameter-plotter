# Signatur: Import, Tab und optische Übertragung

Stand: Fassung 0.1 (Dezember 2026). Diese Datei beschreibt, was im Analyzer für die Signatur-Familie eingebaut ist, wo es liegt und was geprüft wurde.

## Was es ist

Eine Messung (.sNp) lässt sich als Bild (S-Bild, PNG), als kompakte Datei (SBZ), als Klang (WAV) oder als Folge farbiger Rahmen auf dem Bildschirm (SBO) weitergeben und wieder einlesen. Der Rechenkern dafür ist `src/js/kerne/sbild-core.js` (Globale `SBCore`, ohne Abhängigkeiten). Der Analyzer benutzt ihn an drei Stellen.

## 1. Import

`src/app/dateien/signatur-import.js` wandelt Signatur-Dateien beim normalen Import in Touchstone-Dateien zurück. Erkannt werden `.sbild.png`, `.sbz` und `.klang.wav`; eine ausdrücklich gewählte `.png` oder `.wav` wird am Inhalt geprüft. ZIP-Archive, Ordner und Ziehen-und-Ablegen laufen über denselben Weg (`quellen.js`, `import.js`).

- Trägt das S-Bild das Original, kommt die Datei byteidentisch zurück. Ist sie schon in der Sitzung, wird sie als „bereits vorhanden“ erkannt.
- SBZ und Klang haben kein Original. Die Datei wird aus den Werten neu geschrieben, mit einer Kopfzeile „Rekonstruiert aus …“ und mit Quantisierungsfehler. Das steht auch in der Meldung nach dem Import.
- Porteinstellungen reisen mit (Schalter „Porteinstellungen und Ansicht mitgeben“ im Tab, vorgewählt): Portpaare, Abschlüsse, Impedanzen, Referenz, Ansicht, Spuren und Marker der geöffneten Messung, im Format von „Profil in der Datei speichern“. Sie stehen in S-Bild, SBZ, Klang und im optischen Strom (Feld `settings`, wenige Hundert Byte). Beim Einlesen fügt der Import sie als `[SPA-Port-Profile]`-Block in die Touchstone-Datei ein; der Analyzer wendet ihn beim Öffnen an. Die Messwerte bleiben unverändert, nur der Kommentarblock kommt dazu. Gibt es die Datei in der Sitzung schon, bleiben deren Bytes und Einstellungen. Der Konverter (Einzeldatei) wandelt SBZ und Bild ohne diesen Block um.
- Optisch gesendete Originaldatei: Sie reist als ZIP mit ihrem Dateinamen (Deflate, Touchstone-Text schrumpft etwa auf ein Drittel bis die Hälfte). Bis 15.12.2026 ging sie ohne Namen; der Empfänger nannte sie immer `.s2p`, eine s4p oder s6p scheiterte dann beim Import („Frequenzen … streng steigend“). Der Empfänger erkennt jetzt den Inhalt (ZIP, S-Bild, SBZ, Touchstone) und probiert bei Touchstone ohne Namen die Portzahl aus, damit auch ältere Sender funktionieren. Der Status nach dem Empfang bleibt stehen („Empfangen und importiert“ oder die Ablehnung), auch wenn der Tab neu aufgebaut wird.
- Sendeinhalte (Tab „Signatur“, Karte „Optisch senden“), jeweils mit Größe und Rahmenzahl in der Auswahl:
  - **Original (exakt):** ZIP mit Namen, kommt bytegleich an.
  - **Komprimiert (≤ 0,1 %):** Kompaktformat `simonlation.sparam-compact/1` (je Kurve eigene Stützpunkte, Single Ended), Messgrenze = geschätztes Rauschen + 6 dB. Der Empfänger rechnet auf alle Originalpunkte zurück und schreibt Grenze und Herkunft (SHA-256) in den Kopf.
  - **Stark komprimiert (≤ 0,5 %):** vorher nahe der Messgrenze geglättet (bei Portpaaren im Mixed Mode), dann wie oben. Kopf nennt die Glättung.
  - **SBZ:** auch für den Konverter.
  - Ohne eigene Wahl wird ab 60 kB (gepacktes Original) „Komprimiert“ vorgewählt. Gemessen (Modus 7): WE-CMB s4p Original 127 kB / 98 Blöcke, komprimiert 20 kB / 16, stark 12 kB / 10; WE-LAN s6p 160 kB / 123, 40 kB / 31, 25 kB / 20.
- Kamera-Knopf neben „Dateien öffnen“ in der Dateiliste: schließt die Schublade, öffnet den Tab „Signatur“ und startet die Kamera.
- Die Fingerabdruck-Galerie zeigt nur Dateien, die über „+“ zum Vergleich gewählt sind.
- Ein Sammelbild ergibt mehrere Dateien. Ein Messpaket (Original, S-Bild und SBZ derselben Messung) ergibt genau eine Datei, und zwar die genaueste Fassung.

## 2. Tab „Signatur“

`src/app/module/signatur/`:

| Datei | Inhalt |
|---|---|
| `index.js` | Tab, Zustand, Abläufe |
| `messung.js` | Messung aus der Sitzung lesen, Mixed Mode und Impedanz als Kanäle |
| `fingerabdruck.js` | Fingerabdruck mit Namensspalte (und kleine Fassung für die Sitzungsdateien) |
| `welle.js` | Wave-Signature: Stereo, Spuren, Matrix, Impedanz |
| `senden.js` | Speichern (PNG, SBZ, Klang, Messpaket) und optischer Sender |
| `profil.js` | Porteinstellungen der offenen Messung für die Dateien und den Strom, Schalter im Tab |
| `empfang.js` | Kamera und Fotos der Sendefolge lesen, Ergebnis in den Import geben |

Der Tab liest die Datei der Sitzung selbst (nicht den Rechenstand der App), damit Kopfzeilen und Originalbytes erhalten bleiben. Er arbeitet auf der geöffneten .sNp-Datei; Mixed Mode mit den üblichen Paaren ist vorgewählt, Paare lassen sich eintragen. Der Empfang geht auch ohne offene Datei.

## 3. Optische Übertragung

Im Tab (Karte „Speichern und weitergeben“) lässt sich der Konverter mit Sender und Empfänger als einzelne Datei `SBILD-Konverter.html` herunterladen. Er wird beim Klick aus der Vorlage `src/js/kerne/sbild-konverter.html` und dem Kern der Seite zusammengesetzt, läuft offline und macht keine Fremdanfragen. Die Vorlage liegt mit maskierten Skript-Marken (`<\script`, `<\/script`) in einem Textblock der Seite; `senden.js` stellt sie wieder her.

Sender und Empfänger liegen im Tab und (als Einzeldatei) im Signatur-Konverter. Die Kamera braucht einen sicheren Kontext (https oder localhost). Auf GitHub Pages geht sie, aus einer lokalen Datei oder dem Artifact nicht. Fotos der Sendefolge lassen sich immer laden.

Rahmen: G×G Felder (Modus 1: 64, 4 Stufen je Farbkanal), vier ArUco-Marker in den Ecken, Pilotfelder, Reed-Solomon, darüber ein Fontänencode. Jeder Rahmen ist ein eigener Block; fehlende Rahmen sind kein Problem.

## Was geprüft ist, was nicht

Geprüft (Simulation und Browser-Tests):
- `tests/e2e/signatur.mjs`: Tab zeichnet alle vier Ansichten, Speichern, byteidentischer Rückweg, SBZ-Rundlauf, Messpaket ergibt genau eine Datei, Empfang aus Sendebildern, Senden läuft, Porteinstellungen kommen über SBZ in einem zweiten Profil an (Schalter an und aus).
- Empfänger auf simulierten Kamerabildern (JPEG, Perspektive, Unschärfe, Rauschen, Farbübersprechen): Modus 0 gut und mittel, Modus 1 mittel und schlecht, Modus 2 mittel. Rotation um 90 und 180 Grad wird erkannt.

Nicht geprüft:
- Echte Handykamera. Alle Kamerabilder sind simuliert.
- Modus 0 und 2 bei schlechten Bedingungen lesen nicht. Ein erster Handytest mit der echten s6p (Modus 1, 64 × 64 · 4 Stufen) kam nicht durch: Rahmen erkannt, aber zu wenige gelesen.
- Daraufhin gibt es die Modi 6 bis 8 mit doppelt so vielen Paritätssymbolen (bis 32 statt 16 Fehler je 255-Byte-Block, rund 14 % weniger Nutzlast). Simulation mit stärkerer Verschlechterung als „schlecht“ (Rauschen 12, Unschärfe 2, Farbübersprechen 12 %, JPEG 65), s6p mit 21,7 kB als SBZ: Modus 1 liest 0 %, Modus 6 (4 Stufen, stark geschützt) 2 %, Modus 3 (3 Stufen) 71 %, Modus 7 (3 Stufen, stark geschützt) 94 %, Modus 5 und 8 (2 Stufen) 98 %. Die Stufenzahl wirkt stärker als der Fehlerschutz. Vorgabe im Sender ist deshalb Modus 7. Das ist eine Simulation, kein Test mit echtem Gerät.
- Die Klang-Rückwandlung über das Mikrofon gibt es nicht; WAV wird nur als Datei gelesen.
