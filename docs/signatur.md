# Signatur: Import, Tab und optische Übertragung

Stand: Fassung 0.1 (Dezember 2026). Diese Datei beschreibt, was im Analyzer für die Signatur-Familie eingebaut ist, wo es liegt und was geprüft wurde.

## Was es ist

Eine Messung (.sNp) lässt sich als Bild (S-Bild, PNG), als kompakte Datei (SBZ), als Klang (WAV) oder als Folge farbiger Rahmen auf dem Bildschirm (SBO) weitergeben und wieder einlesen. Der Rechenkern dafür ist `src/js/kerne/sbild-core.js` (Globale `SBCore`, ohne Abhängigkeiten). Der Analyzer benutzt ihn an drei Stellen.

## 1. Import

`src/app/dateien/signatur-import.js` wandelt Signatur-Dateien beim normalen Import in Touchstone-Dateien zurück. Erkannt werden `.sbild.png`, `.sbz` und `.klang.wav`; eine ausdrücklich gewählte `.png` oder `.wav` wird am Inhalt geprüft. ZIP-Archive, Ordner und Ziehen-und-Ablegen laufen über denselben Weg (`quellen.js`, `import.js`).

- Trägt das S-Bild das Original, kommt die Datei byteidentisch zurück. Ist sie schon in der Sitzung, wird sie als „bereits vorhanden“ erkannt.
- SBZ und Klang haben kein Original. Die Datei wird aus den Werten neu geschrieben, mit einer Kopfzeile „Rekonstruiert aus …“ und mit Quantisierungsfehler. Das steht auch in der Meldung nach dem Import.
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
| `empfang.js` | Kamera und Fotos der Sendefolge lesen, Ergebnis in den Import geben |

Der Tab liest die Datei der Sitzung selbst (nicht den Rechenstand der App), damit Kopfzeilen und Originalbytes erhalten bleiben. Er arbeitet auf der geöffneten .sNp-Datei; Mixed Mode mit den üblichen Paaren ist vorgewählt, Paare lassen sich eintragen. Der Empfang geht auch ohne offene Datei.

## 3. Optische Übertragung

Im Tab (Karte „Speichern und weitergeben“) lässt sich der Konverter mit Sender und Empfänger als einzelne Datei `SBILD-Konverter.html` herunterladen. Er wird beim Klick aus der Vorlage `src/js/kerne/sbild-konverter.html` und dem Kern der Seite zusammengesetzt, läuft offline und macht keine Fremdanfragen. Die Vorlage liegt mit maskierten Skript-Marken (`<\script`, `<\/script`) in einem Textblock der Seite; `senden.js` stellt sie wieder her.

Sender und Empfänger liegen im Tab und (als Einzeldatei) im Signatur-Konverter. Die Kamera braucht einen sicheren Kontext (https oder localhost). Auf GitHub Pages geht sie, aus einer lokalen Datei oder dem Artifact nicht. Fotos der Sendefolge lassen sich immer laden.

Rahmen: G×G Felder (Modus 1: 64, 4 Stufen je Farbkanal), vier ArUco-Marker in den Ecken, Pilotfelder, Reed-Solomon, darüber ein Fontänencode. Jeder Rahmen ist ein eigener Block; fehlende Rahmen sind kein Problem.

## Was geprüft ist, was nicht

Geprüft (Simulation und Browser-Tests):
- `tests/e2e/signatur.mjs`: Tab zeichnet alle vier Ansichten, Speichern, byteidentischer Rückweg, SBZ-Rundlauf, Messpaket ergibt genau eine Datei, Empfang aus Sendebildern, Senden läuft.
- Empfänger auf simulierten Kamerabildern (JPEG, Perspektive, Unschärfe, Rauschen, Farbübersprechen): Modus 0 gut und mittel, Modus 1 mittel und schlecht, Modus 2 mittel. Rotation um 90 und 180 Grad wird erkannt.

Nicht geprüft:
- Echte Handykamera. Alle Kamerabilder sind simuliert.
- Modus 0 und 2 bei schlechten Bedingungen lesen nicht; dafür gibt es Modus 1.
- Die Klang-Rückwandlung über das Mikrofon gibt es nicht; WAV wird nur als Datei gelesen.
