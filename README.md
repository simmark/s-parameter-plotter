# S-Parameter Analyzer

**Deutsch** · [English](#english)

Offline-Analyse von Touchstone-Dateien (`.s1p` … `.s32p`, `.ts`) im Browser und als installierbare App für Android, Windows und iPhone.

**App öffnen:** https://simmark.github.io/s-parameter-plotter/

Entwickelt von **Simon Mark** · info.simonlation@gmail.com

Alle Berechnungen laufen lokal auf dem Gerät. Messdateien werden nicht hochgeladen.

## Funktionen

- **S-Parameter** Single Ended und Mixed Mode (Sdd, Scc, Sdc, Scd): dB, linear, Phase, entfaltete Phase, Gruppenlaufzeit
- **Ports & Lasten**
  - Portpaare frei kombinierbar, jedes Paar mit eigener Farbe; bereits belegte Ports sind ausgegraut
  - Vorlagen für viele Ports: benachbart, gekreuzt, Hälften
  - Offene Ports mit Open, Short, R, R + jX oder RLC abschließen
- **Modenimpedanz je Paar:** Z_D und Z_C frei wählbar, z. B. 0,1 Ω / 100 Ω für Netzfilter nach CISPR 17
- **Smith-Chart** mit Zᵢₙ am Marker
- **Tab Z · Impedanz:** Zᵢₙ, Z- und Y-Matrix, Serien- und Shunt-Fixture; R/ESR, X, Phase, L/ESL und C als Serien- oder Parallelersatz mit Vorzeichen, Güte Q
- **Tab Z · CISPR 17:2011 § 6.3.1:** Eintor, Zweitor (Serie/Shunt) und Vierport CM/DM; Ω-Kurven standardmäßig log-log
- **ESB-Modell mit automatischer Erkennung:**
  - **CMC:** Cw, Cg, Ct, L, M, k und Eigenresonanzen
  - **Übertrager (T-Modell):** OCL, OCL₀ aus LC-Fit, n, k, Streuinduktivität Lσ (Sekundärseite kurzgeschlossen), Cww, R, f_res, C_par
  - **Einzelbauteil Serie** (L, Ferrit): L, R_DC, SRF, C_p
  - **Einzelbauteil Shunt** (C): C, SRF, ESL, ESR
- **Marker M1–M4**
  - Magnetisches Einrasten auf der Kurve beim Überfahren
  - Marker an der M-Fahne ziehen, die Werte ändern sich live
  - Bei bis zu 4 Kurven stehen die Werte direkt im Diagramm, sonst in der Tabelle
  - Δ zu M1 und Min/Max-Suche
- **Export:** CSV, CSV für deutsches Excel, PNG, Touchstone 2.1; am Handy über das Teilen-Menü
- **Deutsch / English:** Umschalter oben rechts
- **Würth 7490220115** (WE-LAN): Pinbelegung wird erkannt

## Viewer, Port-Profil und Vorlagen (Version 3)

- **Mehrere Dateien:** mehrere Dateien, einen Ordner (mit Unterordnern) oder ein ZIP öffnen bzw. hineinziehen. Die Dateiliste steht links, `Bild↑`/`Bild↓` oder die Pfeile oben blättern. Ansicht und Einstellungen bleiben je Datei erhalten.
- **Vergleich:** `+` neben einer Datei legt deren Kurven über die geöffnete Datei ⟨A⟩, `Δ zu ⟨A⟩` zeigt die Differenz. Bis zu 6 Dateien.
- **Port-Profil in der Datei:** „In Datei speichern“ (Tab Ports & Lasten) schreibt Paare, Abschlüsse, Bezugsimpedanzen und Kurvenauswahl als Kommentarblock in die Touchstone-Datei. Die Messdaten bleiben unverändert.

  ```
  ! [SPA-Port-Profile] 1
  ! SPA name: LAN-Übertrager
  ! SPA pair 1: 1 3
  ! SPA pair 2: 4 6
  ! SPA load 2: open
  ! SPA load 5: open
  ! SPA view: tab=s basis=mm format=db
  ! SPA traces mm: D2:D1 C2:C1 D1:D1 C1:C1
  ! [End SPA-Port-Profile]
  ```

  Touchstone 1.x: Block am Dateianfang. Touchstone 2.x: innerhalb von `[Begin Information]`/`[End Information]`.
- **Lernende Vorlagen:** „Als Vorlage lernen“ speichert einen Verhaltens-Fingerabdruck (|Sdd|, |Scc|, Modenkonversion). Neue Dateien mit gleicher Portzahl werden damit automatisch zugeordnet, auch bei anderer Portreihenfolge.
- **Grenzen des Browsers:** Direktes Überschreiben der Datei geht nur, wenn sie über „Öffnen mit“ (Desktop) oder die Ordnerauswahl geöffnet wurde; sonst wird eine Kopie heruntergeladen. „Öffnen mit“ aus dem Dateimanager gibt es nur auf Desktop-Chrome/Edge, auf Android läuft das über „Teilen“. Nachbardateien eines Ordners sieht die App erst nach einmaliger Ordnerfreigabe.

## Version 4: SPICE-Viewer, Bibliothek, Ersatzschaltbild, dunkles Design

- **SPICE-Bibliotheken:** `.lib`/`.sub`/`.cir` öffnen (auch im ZIP). Jeder Subcircuit wird ein Listeneintrag und per AC-Analyse in S-Parameter umgerechnet. Unterstützt sind R, L, C, K, X und `.subckt` mit Parametern; der Sweep ist links einstellbar.
- **Bibliothek:** „Ablegen“ speichert geöffnete Dateien dauerhaft in der App, in Ordnern je Bauteiltyp. Ein Klick auf einen Ordner lädt ihn zum Durchblättern.
- **Blättern:** `←`/`→` (auch im Diagramm; `Umschalt`+Pfeil bewegt den Marker). Der gewählte Tab bleibt dabei erhalten.
- **Ansicht:** Knopf im Diagrammkopf schaltet normal → reduziert → Vollbild, `Esc` beendet.
- **Marker:** 0 bis 4 Marker; die Tabelle zeigt nur die gewählte Darstellung.
- **Ports verbinden:** Abschluss „Verbinden mit Px“ schließt Pins zu einem Knoten zusammen, der dann aktiv bleibt, in ein Paar geht oder einen Abschluss bekommt.
- **ESB:** L(f) mit Vorzeichen, C über die Thomson-Gleichung mit Kontrolle über der Frequenz, Skala auf den Nennwert begrenzt. Für Induktivitäten und CMCs ein Modell bis zur 2. Resonanz, als SPICE-`.lib` exportierbar.
- **Design:** hell/dunkel, folgt dem System oder dem Knopf oben.

## Version 6: Handy-Kopfzeile und Dark-Mode-Korrektur

- Am Handy zeigt die Kopfzeile nur Logo, Hell/Dunkel und ein Zahnrad. Dateien & Bibliothek, Sprache, Methodik, Export und Installation liegen im Zahnrad-Menü.
- Die Blätterpfeile für mehrere Dateien sitzen am Handy direkt unter dem Diagramm (mit Dateiname und Zähler); am Desktop bleiben sie oben.
- Im dunklen Design waren Akzent- und ausgewählte Buttons (Anwenden, Paar anlegen, Plus wählen, Export, Hell/Dunkel) unleserlich; alle sichtbaren Schaltflächen werden jetzt automatisch auf Kontrast geprüft.

## Version 7: Standardkurven, Kurvenwahl merken, Vorlagenpakete

- Standardkurven je Bauteiltyp: CMC zeigt Sdd21 und Scc21 (Erweitert: + Sdc21), LAN-Übertrager Sdd21, Scc21, Sdd11 und Sdc21 (Erweitert: + Scc11, Sdd22, Scd21). Der Typ kommt aus dem Bauteiltyp-Namen, sonst aus Struktur und Physik.
- Deine Kurvenauswahl und ausgeblendete Kurven gelten pro Bauteiltyp für alle Dateien (auch beim Durchblättern) und bleiben nach einem Neustart erhalten. Die zuletzt angesehene Datei wird beim Start wieder geöffnet.
- „Vorlagen & Einstellungen": Fingerabdrücke und Kurvenwahl als JSON-Paket exportieren, aus Datei oder per https-Adresse (GitHub) laden. Siehe `fingerprints/README.md`.

- Stapel analysieren (Seitenleiste → „Stapel“ oder Vorlagen-Dialog): lernt aus allen geladenen Dateien mit gespeichertem Port-Profil Fingerabdrücke und erkennt die übrigen damit automatisch, auch bei vertauschten Ports. Nicht erkannte Dateien werden als „Unbekannt“ aufgelistet.

## Version 8: Dauerhafter Speicher, Bibliothek, mobile Dateiverwaltung, Achsen

**Dateien bleiben nach F5 erhalten**

- Jede importierte Datei, jeder Ordner und jedes ZIP wird beim Import in den Browserspeicher geschrieben, zurückgelesen und mit dem Original verglichen (SHA-256). Erst danach gilt die Datei als gespeichert.
- Die **Sitzung** (alle geladenen Dateien, die geöffnete Datei, Tab, Ports, Marker, Achsen) ist nach Neuladen, Browser-Neustart und App-Update wieder da.
- Die **Bibliothek** ist die bewusst geordnete Sammlung: mehrere Bibliotheken, Ordner und Unterordner, Suche, Filter nach Portzahl und Bauteiltyp.
- **„In Bibliothek“** bietet: nur die geöffnete Datei, das gesamte ZIP bzw. Importpaket, mehrere ausgewählte Dateien, alle Dateien der Sitzung. Der Dialog zeigt Anzahl, gespeichert, fehlgeschlagen, Prozent und Speicherbelegung und prüft am Ende, was wirklich in der Bibliothek liegt.
- Gleiche Inhalte liegen nur einmal im Speicher. „Sitzung leeren“ löscht nichts aus der Bibliothek, Löschen in der Bibliothek beschädigt keine Sitzungsdatei.
- **Namenskonflikte** (gleicher Ort, anderer Inhalt): Überspringen, Ersetzen oder Umbenennen. Nichts wird unbemerkt überschrieben.
- **Unterbrochene Importe** (Tab geschlossen, Browser beendet, Abbrechen) hinterlassen nichts Halbes. Die App meldet sie beim nächsten Start und räumt auf.
- **ZIP:** verschachtelte Ordner, Unicode-Namen, ZIP64, CRC-Prüfung je Datei; verschlüsselte, beschädigte oder nicht unterstützte Einträge werden einzeln gemeldet. Schutz gegen ZIP-Bomben (100 MiB je Datei, 2 GiB je Archiv, 20 000 Einträge) und Pfade, die aus dem Archiv herausführen.
- **Speicher & Sicherung** (Kopfzeile bzw. Zahnrad-Menü): OPFS ja/nein, belegter und freier Speicher, persistente Speicherung, Anzahl Dateien und Bibliotheken, letzte Sicherung, Funktionstest (schreiben, lesen, vergleichen, entfernen), Sicherung als ZIP exportieren und wieder einspielen.
- Browserspeicher ist **nicht unzerstörbar**: Browserdaten löschen, App deinstallieren oder privater Modus entfernen die Dateien. Deshalb gibt es die Sicherung.
- Daten der Vorversion (Bibliothek und „Zuletzt geöffnet“) werden beim ersten Start übernommen und geprüft.

**Handy**

- Das Ordnersymbol links oben öffnet die Dateiverwaltung als Schublade von links. Schließen mit X, Tippen daneben, Wischen nach links oder der Zurück-Taste.
- Datei antippen → Diagramm → Schublade zu. Kein Sprung an den Seitenanfang, die Scrollposition der Schublade bleibt.

**Diagramme**

- L(f) und C(f) werden mit Vorzeichen gezeichnet; Resonanzen und Vorzeichenwechsel haben keine Lücken mehr.
- Y-Achse **±Log** (symmetrisch logarithmisch) für vorzeichenbehaftete Größen. Die einfache Log-Achse gibt es nur für positive Größen.
- Y-Skala mit der Maus: Mausrad zoomt, Ziehen verschiebt, Doppelklick setzt zurück; Umschalt + Mausrad im Diagramm zoomt ebenfalls vertikal. Minimum und Maximum lassen sich eingeben. Achsen werden je Datei und Ansicht gespeichert.
- Impedanz und CISPR 17 liegen in einem Tab **Z**; gespeicherte Einstellungen bleiben gültig.

**ESB**

- Bei 1- und 2-Port-Dateien wählt die Physik-Erkennung das Modell (induktiv oder kapazitiv) und die Fixture (Serie, Shunt, Eintor). Ein Kondensator in einer Serien-Fixture wird nicht mehr als Induktivität behandelt. Das Ergebnis ist als sicher, wahrscheinlich oder nicht eindeutig gekennzeichnet und lässt sich übersteuern.
- **Modell-Editor für Zweipole:** Die Werte des automatischen Fits lassen sich eintippen (10 µH, 4,7n, 1e-6), per Regler um eine Dekade verstellen, einzeln festhalten und im Fitfenster neu optimieren. Optimiert werden Betrag und Phase der komplexen Impedanz; alle Werte bleiben positiv. Gültigkeitsbereich und Abweichung (dB und Grad RMS) stehen dabei.
- **Modell-Editor für CMC und Übertrager:** Derselbe Editor arbeitet auch mit den Vierpol-Modellen. CMC: M, Lσ, R_σ (Verluste der Streuung, parallel zu Lσ), R_w, R_Fe, Ct, Cw, Cx, Cg; optimiert wird auf Betrag und Phase der vier natürlichen Moden (G, V, H, D), jeder Punkt gewichtet nach seiner Auflösbarkeit. Übertrager: L_m, Lσ, n, R₁, R₂, R_Fe, C_p sowie die Wicklungskapazität in zwei Teilen (Cwa zwischen gleichnamigen Anschlüssen, Cwx über Kreuz); optimiert wird auf Z₁₁, Z₂₂, Z₂₁ und die Kurzschlussimpedanz Z_k. Die Startwerte sind die der Auswertung; Schaltbild, Modellkurve und SPICE-Export (Vierpol mit gekoppelten Induktivitäten, k = 1) zeigen immer die Schaltung des Editors. Annahmen, die eine Klemmenmessung nicht prüfen kann (hälftige Streuung, symmetrische CMC), stehen beim Editor.
- **Bestimmtheit je Parameter:** Jede Zeile des Vierpol-Editors zeigt, wie fest die Messung im Fitfenster den Wert legt (gut ≤ ± 10 %, schwach ≤ ± 100 %, nicht bestimmt). „Optimieren“ hält nicht bestimmbare Werte automatisch auf ihrem Wert vor dem Lauf fest (abschaltbar); eine Gegenprobe lässt Werte frei, ohne die der Fit spürbar schlechter wird. Werte, die der Fit gegen null drückt, gelten als „klein“, nicht als unbestimmt.
- **Kernglieder der CMC:** Auswahl 1, 2 oder 3 Glieder M ∥ R_Fe; die Startwerte kommen aus der Verteilung der Relaxationszeiten, die aus der Messung freigestellt wird. „Anzahl prüfen“ fittet alle drei und übernimmt die kleinste Anzahl, die die Messung trägt (ein weiteres Glied muss die Abweichung um mindestens 10 % senken und eine eigene Zeitkonstante behalten). Schaltbild-Tabelle und SPICE-Export zeigen alle Glieder.
- **Optimierer:** Levenberg-Marquardt zusammen mit dem Simplex (das Beste aus beiden), danach proximale Nachiteration: Gut bestimmte Werte werden nicht mehr zu den Startwerten gezogen (synthetisch < 0,01 % statt bis zu 8 % bei R_Fe). Die Phase geht als Sehne auf dem Einheitskreis ein, ohne Sprung bei ±180°. Die Rechnung läuft im Hintergrund (Web Worker), die Seite bleibt bedienbar. Methode und Befunde: [docs/esb-fit.md](docs/esb-fit.md).
- **Übertrager auf natürlichen Moden:** Optimiert wird auf Mode M (Magnetisierung), Mode σ (Streuung) und ihrer Kopplung, primärbezogen. Das Fitfenster reicht bis über die Resonanz von Mode σ, denn erst dort zeigt sich C_wa. Damit sind C_p, C_p2 (neu, über der Sekundärwicklung), C_wa und C_wx bestimmbar; ihre Startwerte kommen aus den Moden. Ein optionales Wirbelstromglied Lσ_e ∥ R_e bildet die zu hohen Frequenzen abfallende Streuinduktivität ab. Synthetisch werden alle Werte auf ≤ 1 % gefunden, auch R₁ und R₂.
- **R_w bei CMCs:** Der Editor nennt R_w den gesamten Serienwiderstand der Messung. Bei der WE-CMB 744823601 sind das rund 0,5 Ω je Wicklung bei einem Datenblattwert von höchstens 13 mΩ; der Rest stammt aus der Messanordnung. Für ein Bauteilmodell den Datenblattwert eintragen und festhalten.
- **LAN-Übertrager mit Mittelanzapfung (6 Ports):** WE-LAN-Dateien werden aus Herstellerkopf und Pin-Skizze erkannt: je Seite drei aufeinanderfolgende Pins, die mittlere ist die Anzapfung und bleibt offen; Primär P1/P3, Sekundär nach Punktkonvention (das Tor, das in der Skizze in derselben Zeile wie Port 1 steht, ist Plus). Der Knopf „<Artikelnummer> · CT Open“ setzt diese Zuordnung. Die Messung prüft die Polarität, der Editor zeigt sie an. 7490220115 behält seine bisherige Zuordnung.
- **Bibliothek ordnen:** Dateien und Ordner lassen sich umbenennen und verschieben (Stift-Knopf in jeder Zeile), Bibliotheken umbenennen. Ein Vorgang gelingt ganz oder gar nicht; ein belegtes Ziel wird abgelehnt, nichts wird überschrieben.
- **Y-Achse am Touchscreen:** Skala links ziehen verschiebt, zwei Finger übereinander zoomen, Doppeltippen auf die Skala stellt die Automatik wieder her.
- **Marker und Fit:** „M“ neben einem Parameter übernimmt den Startwert vom aktiven Marker (L = X/ω, C = −1/(ωX), R = Re Z, C der Resonanz). „Fenster = M1 … M2“ begrenzt den Fit auf den Bereich zwischen zwei Markern. Beim Übertrager setzt „= Marker“ die Auswertefrequenz für OCL, n und k.
- Messkurve und Modellkurve liegen gleichzeitig im Diagramm. Die Messdaten werden nie verändert.
- **Modelle:** induktiv R₀ + (L₁ ∥ C₁ ∥ R₁) + zweiter Kreis; kapazitiv ESR + ESL + C. Beide lassen sich als SPICE-`.lib` speichern oder direkt als Modell öffnen.
- **CMC-Schaltbild mit Werten:** je Wicklung R_w, Streuinduktivität Lσ = L − M und gekoppelter Teil M mit k, dazu R_Fe, Ct, Cw, Cg. Ein Fitwert, den das gewählte Band nicht bestimmt (negativ), erscheint als „n. b.“ mit Hinweis.
- **Übertrager-Schaltbild mit Werten:** R₁, Lσ₁, L_m ∥ R_Fe, idealer Übertrager 1 : n, Lσ₂, R₂, C_p, Cww. Die Aufteilung der Streuung auf Primär- und Sekundärseite ist von den Klemmen aus nicht messbar und als Annahme gekennzeichnet.
- Schaltbilder lassen sich vergrößern und verschieben, auch am Handy.

## Version 9: Connector Studio

- **Neuer Tab „Connector“:** Profil wählen (USB-C Receptacle mit 48 Ports, RJ45 8P8C mit 16 Ports, LAN-Magnetics S4P/S6P/S12P), automatische Portzuordnung mit Kategorie (eindeutig · wahrscheinlich · mehrere mögliche · nicht zuverlässig bestimmbar) und Begründung, technische Pinansicht beider Seiten mit Zoom, manuelle Korrektur je Port, Polarität je Seite, Paare tauschen, Steckorientierung drehen, Seiten tauschen.
- **Übernahme in die Analyse:** gewählte Paare als Mixed-Mode-Paare, übrige Ports abgeschlossen; Kanaltabelle (SDD21, SDD11, SCD21) und Kopplungsmatrix mit IL/NEXT/FEXT aus der Zuordnung, Klick öffnet die Kurve.
- **Vorlagen:** Zuordnung speichern, auf ähnliche Dateien anwenden, als versioniertes JSON (`simonlation.port-map`) exportieren und importieren.
- **Bis 64 Ports** (vorher 32), z. B. `.s48p`.
- Datenmodell, Algorithmus, Quellen und Grenzen: `docs/connector.md`.

## Version 10: Multiport, 0/α/β, Zeitbereich, Augendiagramm

- **Port-Map-Datei:** Im Tab Connector lässt sich eine JSON-Datei mit Pin, Seite, Signal und Rolle je Port sowie den Differenzpaaren laden (`simonlation.portmap.v1`, auch die Sidecar-Dateien des synthetischen Testpakets). Daraus entsteht ein Profil für genau diese Datei; es wird mit der Sitzung gespeichert.
- **Kanalprüfung:** je Kanal größte |SDD21| zwischen den Enden und Polarität (Phase nahe 0° oder 180°). Vertauschtes + / − an einem Ende wird gemeldet, Paare ohne gemeinsamen Namen (Fan-out, Übertrager PRI/SEC) werden über die Messung verknüpft.
- **Übersprechen und Laufzeit (Phase 2):** PSNEXT an beiden Enden, PSFEXT, stärkster Störer, Gruppenlaufzeit je Kanal, Lane-Abweichung, Skew im Paar; Diagramm je Kanal. Keine Grenzwerte.
- **Dreileitergruppen 0/α/β (Phase 3):** im Tab Ports & Lasten, z. B. 3-Phasen-CMC. Leistungsinvariante Clarke-Transformation, Kurven S00·21, Sαα·21, Sββ·21 und Konversion. Touchstone-Export dieser Basis wird abgelehnt (das Format kennt sie nicht).
- **Neuer Tab „Zeitbereich“ (Phase 5/6):** Sprung- und Impulsantwort, TDR-Impedanz, Fenster, Gauß-Flanke; NRZ-Augendiagramm mit PRBS7/9/11, Augenhöhe, -breite und Peak-Distortion. Hinweise bei logarithmischer oder dünner Abtastung und bei geführter Phasenentfaltung.
- Die automatische Zuordnung liest Portnamen wie `LEFT | A1 | GND | ground` und setzt nicht mehr voraus, dass Nahübersprechen stärker ist als Fernübersprechen.
- **Rechen-Worker:** Netzwerk, Übersprechen und Augendiagramm laufen außerhalb der Seite (gleiche Ergebnisse, Rückfall auf die Seite ohne Worker). Die Port-Tabelle legt ihre Auswahllisten erst bei Benutzung oder im Leerlauf an.
- Behoben: Einstellungen einer Datei gingen verloren, wenn innerhalb von 0,3 s zu einer anderen Datei gewechselt wurde.
- Methode, Prüfungen und Grenzen: `docs/multiport-zeitbereich.md`.

## Version 12: Tab „Quelltext“

- Neuer Tab **Quelltext**: Touchstone-Datei als Text, Messwerttabelle, Matrix je Frequenzpunkt und Portzuordnung. Jede Änderung wird sofort mit dem Import-Parser geprüft, mit Zeile und Spalte. Der Entwurf wird lokal gesichert, der Formatwechsel RI/MA/DB ändert keine Werte. „Als Analyse öffnen“ importiert eine Kopie, das Original bleibt. Der Knopf „Quelltext“ an den Markern springt in den Frequenzblock (`docs/quelltext.md`).
- Erste Drittkomponente: **CodeMirror 6 (MIT)** für den Editor. Sie wird aus festgelegten Versionen gebaut, die Lizenztexte stehen im Block und im Lizenzdialog (`docs/drittkomponenten.md`).
- Connector: Signalwege (`paths`) für Übersprechen und Kanalprüfung, Ansicht der Steckseite (Stecker/Buchse) für RJ45, HDMI und MagJack. **Polarität nur noch mit Phasenbezug** (`polarityReference` in der Port-Map), sonst „unbestimmt“. Port-Maps und Vorlagen mit Widersprüchen werden ganz abgelehnt.
- Erweiterungspunkte: `registerSlot`, Tab-Platz (`after`) und eigenes Symbol (`iconPath`), Link `…/#<ansicht>`.

## Version 11: Modularer Aufbau

- Der Quelltext liegt in `src/`, die App in `src/app/` als ES-Module mit eigenem Gültigkeitsbereich, in Schichten: `basis/`, `dateien/`, `analyse/`, `module/` (Fachmodule), `oberflaeche/`. `python3 tools/build.py` bündelt sie zu einer einzigen `index.html`, ohne fremde Werkzeuge.
- Fachmodule (Ports & Lasten, Connector Studio, Zeitbereich, ESB, Packs) melden Tabs, Knöpfe, Formulare, Auswahllisten und ihren Zustand pro Datei über `basis/erweiterung.js` an. Ein neuer Tab ist eine neue Datei.
- `tests/module.mjs` prüft Modulgrenzen und Schichten, `tests/e2e/erweiterung.mjs` baut die App mit einem Probemodul. Am Verhalten der App ändert sich nichts.
- Aufbau, Regeln und Anleitung für ein neues Modul: `docs/aufbau.md`.

## Tests

```
node tests/static.mjs            # Lizenz, index.html passt zu src/, Cache-Version, Syntax
node tests/module.mjs            # Modulgrenzen und Schichten in src/app
node tests/magnetic.unit.mjs     # Bauteil-Erkennung
node tests/rf.reference.mjs      # RF-Mathematik gegen Referenznetzwerke und gegen main
node tests/multiport.mjs         # Port-Map, Kanalprüfung, Übersprechen, Skew, 0/α/β (analytisch)
node tests/timedomain.mjs        # Zeitbereich und Auge gegen analytische Fälle
SPA_PACK=/pfad node tests/pack.mjs   # synthetisches Testpaket (21 Dateien, nicht im Repository), mit NumPy-Gegenrechnung
node tests/e2e/run.mjs           # alles: dazu Browser-Abläufe A–D, ZIP, Speicher, Achsen, ESB, Englisch (braucht Playwright und Chrome)
node tests/e2e/run.mjs --fast    # nur die Gruppen ohne Browser
node tests/e2e/erweiterung.mjs   # ein Probemodul klinkt sich nur über die Erweiterungspunkte ein
node tests/e2e/quelltext.mjs     # Tab Quelltext: Prüfung, Bearbeiten, Entwurf, Umrechnung, Übernahme, Englisch
node tests/e2e/perf.mjs          # Zeitmessung mit 100 und 1000 Dateien
SPA_PRIVATE_DATA=/pfad node tests/real.data.mjs   # echte Herstellerdaten gegen das Datenblatt (Dateien nicht im Repository)
```

Tests und Werkzeuge brauchen einmalig `npm install` (Playwright, acorn, eslint-scope; die App selbst braucht keine Pakete). Die Browser-Tests (oder `CHROME_PATH=/pfad/zu/chrome`). Alle Testdaten sind synthetisch und werden zur Laufzeit erzeugt. Was nur am echten Gerät geprüft werden kann, steht in [docs/geraetetests.md](docs/geraetetests.md). Aufbau des Speichers: [docs/speicher.md](docs/speicher.md).

## Bauteil-Erkennung (Physik)

- Beim Öffnen von 1-, 2- und 4-Port-Dateien wertet die App die komplexe S-Matrix aus. Vierpole: Wicklungspfade, L₁, L₂, k, Windungsverhältnis, Kernverlust, Eigenresonanz, Sdd21/Scc21/Sdc21. Daraus folgt der Kandidat CMC, gekoppelte Doppeldrossel, Übertrager oder „nicht eindeutig“. Zweipole: Induktivität (Ferrit, Luft/Keramik, Perle), Kondensator, Widerstand.
- Die Karte „Bauteil-Erkennung“ im Tab Ports zeigt Begründung, Herstellerangabe aus dem Dateikopf (getrennt bewertet) und die Knöpfe „Als Leitungen/Wicklungen übernehmen“. Nichts wird ohne Klick übernommen.
- Eine gelernte Vorlage wird nicht mehr automatisch angewendet, wenn die Messung ihrer Klasse widerspricht (z. B. „CMC“-Vorlage auf einer Doppeldrossel).
- Gelernte Vorlagen speichern zusätzlich Klasse und Physik-Fingerabdruck (spa-pack v1, optionale Felder).
- Methode, Ergebnisse und Grenzen: [docs/magnetik-erkennung.md](docs/magnetik-erkennung.md). Tests: `node tests/magnetic.unit.mjs`.

## Lizenz

© 2026 Simon Mark · info.simonlation@gmail.com. Alle Rechte vorbehalten. **Proprietäre Software, kein Open Source.**

Das Repository ist öffentlich lesbar. Das ist keine Freigabe: Kopieren, Verändern, Weiterverbreiten oder Einbauen des Quelltexts in andere Produkte, auch in Teilen, ist nur mit vorheriger schriftlicher Zustimmung des Rechteinhabers gestattet. Die bestimmungsgemäße Nutzung der bereitgestellten Web-App ist erlaubt.

Das gilt ausdrücklich auch für alle Ergänzungen wie TDR-Analyse und Messdatenvergleich, den Tab „Schaltbild“, den SPICE-Löser und den eingebundenen Netlist-Kern des SPICE Netlist Viewers (ebenfalls von Simon Mark, LICENSE.txt Abschnitt 1a).

Die vollständigen Bedingungen stehen in [LICENSE.txt](LICENSE.txt) und in der App unter **Lizenz**. Die App enthält keine Softwarekomponenten Dritter.

## Bedienung

| Maus | Touch | Wirkung |
|---|---|---|
| Klick | Tippen | Marker setzen |
| Über Kurve fahren | – | Wert mit magnetischem Einrasten |
| M-Fahne ziehen | M-Fahne ziehen | Marker verschieben |
| Bereich ziehen / Mausrad | Zwei Finger | Frequenzachse zoomen |
| Doppelklick | Doppeltippen | Zoom zurücksetzen |
| – | Waagerecht wischen | Aktiven Marker verschieben |

| Mausrad / Ziehen auf der Y-Skala | – (Achsendialog) | Vertikale Achse zoomen / verschieben |
| Doppelklick auf die Y-Skala | – | Vertikale Achse zurücksetzen |

Alle geladenen Dateien (je bis 100 MiB, bis 1000 je Sitzung) bleiben mit Portkonfiguration, Ansicht, Markern und Achsen auf dem Gerät gespeichert.

## Installation auf Android

1. https://simmark.github.io/s-parameter-plotter/ in **Chrome** öffnen.
2. Auf das Handy-Symbol oben rechts tippen oder Chrome-Menü **⋮ → App installieren**.
3. Die App startet vom Startbildschirm, auch offline.
4. Messdatei öffnen: In der App die Dateischaltfläche nutzen, oder im Dateimanager bzw. in einer Mail die `.sNp`-Datei **teilen → S-Analyzer**.

Windows: Installationssymbol in der Adressleiste von Chrome oder Edge. iPhone: Safari **Teilen → Zum Home-Bildschirm**.

## Simulator (in Arbeit)

`simulator.html` ist eine zweite Seite im selben Repo: kleine lineare Schaltungen im Frequenzbereich lösen und gegen Single-Pair-Ethernet-Grenzwerte prüfen. Stand: Rechenkern mit Textnetzliste, grafischer Schaltplan-Editor, 10BASE-T1L als erster Standard.

Das Schaltbild und die Netzliste sind dieselbe Schaltung: Eingaben im Schaltbild schreiben die Netzliste neu, Eingaben im Textfeld lesen das Schaltbild neu ein. Bausteine über die Leiste einfügen, Anschlüsse (Kreise) per Ziehen verbinden, Doppelklick = Masse, Rechtsklick = trennen. Touchstone-Blöcke wählen ihre Datei im Eigenschaftenfeld, die Zahl der Pins folgt der Datei.

**Öffnen:** https://simmark.github.io/s-parameter-plotter/simulator.html

| Datei | Inhalt |
|---|---|
| `sim/rf-core.js` | Rechenkern des Analyzers, erzeugt aus `index.html` mit `python tools/extract_core.py` |
| `sim/sim-core.js` | Netzliste, modifizierte Knotenanalyse, Touchstone-Blöcke, Mixed Mode |
| `sim/schematic.js` | Schaltplan-Editor (SVG): liest und schreibt die Netzliste, Anordnung wird im Browser gemerkt |
| `sim/limits.js` | Grenzkurven als Daten, jede mit Quelle und Prüfstatus |
| `sim/templates.js` | Vorlagen (10BASE-T1L MDI, Lagevergleich der Gleichtaktdrossel, Speisung, Touchstone-Block) |
| `sim/data/` | Öffentliche Messdaten von Würth Elektronik: `74930000.s7p` (WE-STST), `744235251.s4p` (WE-CNSW). Der Simulator lädt sie bei Bedarf nach |
| `tests/` | `python tests/reference.py` rechnet die Referenz mit numpy und scikit-rf, `node tests/run-tests.js` vergleicht |

Netzliste (Werte wie in SPICE, `1m` = Milli, `1Meg` = Mega, Masse = `0`):

```
R1 a b 50                 Widerstand
C1 a b 100n esr=0.02      Kondensator, optional esr= esl=
L1 a b 470u rs=0.1        Spule, optional rs= cp= rp=
K1 L1 L2 0.998            Kopplung zweier Spulen (Punkt am 1. Knoten)
T1 p+ p- s+ s- 2          idealer Übertrager, ü = Up/Us
S1 n1 n2 n3 n4 ref=0 file=datei.s4p   Touchstone-Block
P1 mdi_p 0 50             Port mit Bezugsimpedanz
.pair 1 2                 Ports 1 und 2 als Mixed-Mode-Paar
.sweep log 100k 20MHz 401
.standard 10BASE-T1L [powered]
```

Portbelegung der mitgelieferten Dateien (aus den Messdaten bestimmt, nicht aus der Skizze im Dateikopf):

- `74930000.s7p`: P1 und P3 sind die Enden der Wicklung mit Mittelanzapfung P2. Die zweite Seite besteht aus den Hälften P5–P4 und P7–P6; mit P5 + P6 verbunden liegen die Enden an P7 (gleichphasig zu P1) und P4.
- `744235251.s4p`: Die Wicklungen liegen zwischen P1–P2 und P3–P4. Ein Leiterpaar ist also (P1, P3) auf der einen und (P2, P4) auf der anderen Seite. Die Datei beginnt bei 300 kHz.

Grenzen: nur lineare Kleinsignalanalyse, Touchstone-Blöcke werden nicht extrapoliert, und der Simulator ist noch nicht im Offline-Cache der App (`sw.js`, `tools/build.py`). Nach einer Änderung am Rechenkern in `index.html` muss `tools/extract_core.py` neu laufen.

## GitHub Pages

Settings → Pages → *Deploy from a branch* → `main` / `(root)`.

## Aktualisieren

Der Quelltext liegt in `src/`, `index.html` ist daraus erzeugt (Aufbau: `docs/aufbau.md`). Nach jeder Änderung läuft `python3 tools/build.py`: Es schreibt `index.html` aus `src/` und die Cache-Version (Hash der App-Dateien) in `sw.js`. Das muss vor jedem Commit laufen, der die App ändert: Ohne neue Version zeigt eine installierte App weiter die alte `index.html` aus dem Cache. `python3 tools/build.py --check` prüft beides, `node tests/static.mjs` ebenfalls. Installierte Apps zeigen beim nächsten Öffnen „Neue Version verfügbar → Neu laden“. Gespeicherte Dateien bleiben bei einem Update erhalten.

---

## English

Offline analysis of Touchstone files in the browser and as an installable app (Android, Windows, iPhone). Developed by **Simon Mark** · info.simonlation@gmail.com. All calculations run locally; files never leave the device.

Highlights:
- Single-ended and mixed-mode S-parameters.
- Colour-coded port pairs with per-pair mode impedances, e.g. 0.1 Ω / 100 Ω.
- Smith chart, impedance and CISPR 17 evaluation (log-log Ω plots).
- Equivalent circuits with automatic detection: CMC, transformer T model with OCL, leakage, Cww, n and k, and series/shunt components.
- Up to four markers with magnetic hover and draggable tags.
- CSV/PNG/Touchstone export.
- German/English UI.

**Install on Android:** open the link in Chrome → ⋮ → *Install app*. Share `.sNp` files to *S-Analyzer* to open them.

### Viewer, port profile and templates (version 3)

Open several files, a folder or a ZIP; step through with PgUp/PgDn; overlay up to 6 files and show the difference to the open file. "Save to file" stores pairs, terminations, reference impedances and the curve selection as a comment block (`! [SPA-Port-Profile] 1 …`) inside the Touchstone file (2.x: inside `[Begin Information]`). "Learn as template" stores a behaviour fingerprint that assigns the ports of similar files automatically, even with a different port order.

### Version 4

SPICE library viewer (R, L, C, K, X, parameterised subcircuits → S-parameters), in-app library with folders, arrow-key stepping, reduced and full-screen view, 0–4 markers, tying ports together, equivalent circuit up to the second resonance with SPICE export, dark theme.

### Version 8

Durable storage: every imported file, folder and ZIP is written to browser storage (OPFS, IndexedDB as fallback), read back and verified, so the session survives reloads, restarts and updates. Libraries with folders, search and filters; adding the open file, a whole ZIP or a selection with progress and a verified result. Robust ZIP reader (ZIP64, CRC, size limits, path checks). Storage diagnosis, self test, backup export and import. On phones the file manager is a drawer from the left. Signed L(f)/C(f), symmetric log Y axis, Y axis by mouse, one tab "Z" for impedance and CISPR 17. Equivalent-circuit model and fixture for one- and two-port files follow the physics detection. Model editor for two-poles: type, drag, fix and re-optimise parameters on magnitude and phase inside a fit window set by markers; SPICE export of the edited model. CMC and transformer drawings carry the fitted values, including leakage inductance per winding and the ideal 1 : n transformer. The four-terminal editor shows per parameter how firmly the measurement fixes it and keeps undetermined values fixed while optimising; the CMC model has a loss resistor R_σ across the leakage and 1–3 core sections, with start values from the relaxation times of the measured core and a check of how many sections the measurement supports. Fits combine Levenberg–Marquardt with the simplex and run in a web worker. WE-LAN 6-port files with centre taps are recognised from the header and pin sketch (taps open, secondary by dot convention).

### License

© 2026 Simon Mark. All rights reserved. **Proprietary software, not open source.** The repository is publicly readable; that is not a release: copying, modifying, redistributing or incorporating the source code, in whole or in part, requires the prior written permission of the copyright holder. Using the provided web app for its intended purpose is permitted. This expressly covers all additions such as TDR analysis and comparison of measurements, the Schematic tab, the SPICE solver and the embedded netlist core of the SPICE Netlist Viewer (also by Simon Mark, LICENSE.txt section 1a). Full terms: [LICENSE.txt](LICENSE.txt) and in the app under **License**. The app contains no third-party software components.
