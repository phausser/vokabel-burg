# PLAN

## Dateien
- `index.html` – Canvas, HUD, Menü- und Ende-Overlay, CSS. Lädt `vocabulary-access-3.js` und dann `game.js`.
- `game.js` – die ganze Spiellogik.
- `vocabulary-access-3.js` – bleibt unverändert, wird gelesen.

## Schritte
1. Vokabeln parsen (Paare) und validieren. Optionen für die Anzahl berechnen.
2. Menü: Richtung + Anzahl wählen, Bestzeit anzeigen (`localStorage` key `vokabelburg-best-<dir>-<count>`).
3. Spielzustand: `order`, `idx`, `errors`, `startTime`, `room` (Frage, Antworten, richtiger Index, vergitterte Türen), `monsters`.
4. Raum-Geometrie: Canvas 960×720, Schild oben, 4 Türen in der Nordwand, Rücktür im Süden.
5. Spieler: Bewegung, Wand-Kollision, Türen auslösen, Schwerthieb (Reichweite + Richtungskegel).
6. Monster: fliehen vor dem Spieler, Zufalls-Haken, kurze Sprints. Hit = Tod mit Partikeln.
7. Raumwechsel: richtig → nächster Raum bzw. goldene Tür; falsch → Monster-Raum → zurück.
8. Grafik: vorgerenderte Pixel-Texturen (Stein, Holzboden, Bruchstein, Tür) mit Seed-Zufall. Ritter und Monster aus Rechtecken.
9. Sound: Oszillator- und Noise-Helfer.
10. Ende-Screen, Rekord speichern, Esc/M, Touch-Steuerung.
