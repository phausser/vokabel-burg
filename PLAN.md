# PLAN

## Dateien
- `index.html`: Layout, HUD, Vokabel-Leiste, Menü- und Ende-Overlay. Lädt Three.js (CDN, 0.149), `vocabulary-access-3.js`, `logic.js`, `game.js`.
- `logic.js`: reine Logik ohne DOM (Vokabeln parsen, Fragen bauen, Türanzahl-Optionen, Zeitformat). Läuft im Browser und in Node.
- `game.js`: 3D-Szene, Ritter, Monster, Eingabe, Sound, Spielablauf.
- `vocabulary-access-3.js`: die Vokabelliste, frei editierbar.
- `test/`: node:test-Tests. `eslint.config.js`: Lint-Regeln.

## Aufbau game.js
1. Pixel-Texturen (16×16, seeded) → Three.js-Materialien mit NearestFilter.
2. `buildRoom(kind)`: Raum aus InstancedMesh-Blöcken. Je nach Typ (`question`, `golden`, `monster`) Türöffnungen, beschriftete Türen (Canvas-Textur), Schild, Gitter, Fackeln.
3. Ritter und Monster aus Boxen, Animation über Rotation der Gliedmaßen.
4. Spielablauf: richtig → nächster Raum; falsch → Monster-Raum (k-ter Fehler = k Monster) → zurück; goldene Tür → Zeit stoppen, Rekord in `localStorage`.
5. Kamera folgt schräg von hinten. Eingabe über Tastatur oder Tippen (Raycast auf den Boden).
6. Sound: WebAudio-Oszillatoren und Rauschen.
