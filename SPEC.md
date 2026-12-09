# SPEC – Vokabel-Burg

Ein 3D-Lernspiel im Klötzchen-Look (Minecraft-artig, eigene Grafik, keine Original-Assets). Die Kamera schaut schräg von hinten (Third-Person). Ein Ritter läuft durch die Räume einer Burg und beantwortet Vokabeln, indem er durch die richtige Tür geht.

## Start-Bildschirm
- Richtung: **Deutsch → Englisch**, **Englisch → Deutsch**, **Englische Schreibweise**,
  **Deutsch → Französisch**, **Französisch → Deutsch** oder **Französische Schreibweise**.
- Anzahl der Türen (Vokabeln) in der Runde:
  - `⌈n/2⌉ · n` (die absoluten Zahlen stehen auf den Buttons)
- Für die gewählte Kombination steht die **Bestzeit** da.
- „Start“ (oder Enter) startet die Runde und die Uhr.

## Vokabeln
- Englisch: https://phausser.github.io/vokabeln/script/vocabulary-access-3.js mit `const vocabulary = ["en", "de", "en", "de", …]`.
- Französisch: https://phausser.github.io/vokabeln/script/vocabulair-1.js im selben Format (`["fr", "de", …]`). Die Datei wird als Text geladen und nur ausgelesen, nicht ausgeführt.
- Was auskommentiert ist, zählt nicht. Ändert man die Datei dort, gilt nach einem Reload die neue Liste.
- Die Reihenfolge ist zufällig. In einer Runde kommt keine Vokabel doppelt dran.

## Frage-Raum
- Oben auf einem Schild steht die Raumnummer (z. B. `3/10`) und die deutsche Vokabel, darunter sind 4 Türen mit je einer Antwort. Genau eine ist richtig.
- Im Modus **Englische Schreibweise** sind drei Antworten leicht abgewandelte Schreibfehler der englischen Vokabel (z. B. vertauschte Buchstaben oder `ie`/`y`).
- Im Modus **Französische Schreibweise** sind es typische Französisch-Fehler: falscher Artikel (`le`/`la`, `un`/`une`, `l'` → `la`; höchstens einmal pro Frage), Akzente weg oder falsch (`é`/`è`/`ê`, `à`, `ç`, `î`), Lautschrift (`eau` → `o`, `-er` → `-é`/`-ez`, `an`/`en`, `qu` → `k`, `ch` → `sch`), stumme Buchstaben, Doppelkonsonanten, Apostroph/Bindestrich und Verwechsler wie `ou`/`où`, `est`/`et`, `a`/`à`.
- In den Übersetzungsmodi sind die 3 falschen Antworten zufällige andere Vokabeln aus der Liste, ohne Dubletten.
- Unten ist die Tür, durch die man gekommen ist. Sie bleibt offen (nur Deko).
- **Richtige Tür** → neuer Raum mit der nächsten Vokabel.
- **Falsche Tür** → Monster-Raum. Die Vokabel wird ans Ende der Raumfolge gehängt und später noch einmal gespielt. Jeder weitere Fehler hängt sie erneut ans Ende. Die goldene Tür kommt erst, wenn auch diese Wiederholungen richtig sind.

## Monster-Raum
- Beim ersten Fehler der Runde erscheint **1 Monster**, bei jedem weiteren **2**.
- Die Monster sind harmlos, laufen aber weg und schlagen Haken. Ein Schwerthieb besiegt eins. Sie haben keine Sprechblase.
- Die Tür zum nächsten Raum ist vergittert, bis alle Monster besiegt sind.
- Danach blendet eine Schriftrolle ein (Pergament im Klötzchen-Look) mit der Frage und der richtigen Antwort. Sie verschwindet nach kurzer Zeit oder beim nächsten Schwerthieb. Die Tür dahinter ist in der Zeit schon offen.

## Anzeige
- Keine Kopfzeile. Während des Spiels steht unten rechts nur die Uhr (über ihr im Monster-Raum der ⚔-Button). Die Fehlerzahl wird erst am Ende gezeigt.

## Ziel
- Nach der letzten richtigen Antwort kommt ein Raum mit der **goldenen Tür**. Wer hindurchgeht, stoppt die Uhr.
- Die Bestzeit gilt pro Kombination aus Richtung und Anzahl und wird in `localStorage` gespeichert.
- Am Ende sieht man Zeit, Fehlerzahl und Bestzeit (bei neuem Rekord mit Hinweis).

## Steuerung
- Laufen: Pfeiltasten / WASD. Hauen: Leertaste. Ton an/aus: M. Zurück zum Menü: Esc.
- Am Tablet: tippen = hinlaufen. Tippen in die Nähe eines Monsters = Schwerthieb.
- Handy/Tablet: ⚔-Button unten rechts im Monster-Raum (dreht zum nächsten Monster und haut). Unten links liegen 🔊 (Ton) und ⏸ (Pause/Beenden).
- Geht die Seite in den Hintergrund, pausiert das Spiel (die Uhr bleibt stehen).

## Mobil
- Gedacht fürs Querformat (im Menü steht im Hochformat ein Hinweis). Im Hochformat bleibt es spielbar: Die Kamera geht weiter zurück, damit alle 4 Türen ins Bild passen.

## Sound
- Kleine 8-Bit-Effekte über die WebAudio-API: Tür, richtig, falsch, Schwert, Treffer, Sieg. Keine Audiodateien.

## Technik
- HTML + JavaScript, einzige Dependency: Three.js 0.149 (klassischer Build per CDN). Kein Build. `index.html` lässt sich direkt öffnen (braucht beim Laden Internet für Three.js).
- Die Vokabel steht auf einem Schild oberhalb der Türen.
