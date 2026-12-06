# Vokabel-Burg

Vokabel-Lernspiel im 3D-Klötzchen-Stil: Ein Ritter läuft durch eine Burg und wählt die Tür mit der richtigen Übersetzung. Falsche Türen schicken ihn in einen Raum mit flüchtenden Monstern.

**Spielen:** https://phausser.github.io/vokabel-burg/, oder lokal `index.html` im Browser öffnen (braucht Internet für Three.js).

Details zu den Regeln: [SPEC.md](SPEC.md) · Aufbau: [PLAN.md](PLAN.md)

## Steuerung
Pfeiltasten/WASD laufen · Leertaste Schwerthieb · M Ton · Esc Menü · Tablet: tippen

## Vokabeln ändern
`vocabulary-access-3.js` bearbeiten: immer abwechselnd `"englisch", "deutsch",`. Auskommentierte Blöcke (`/* … */`) zählen nicht. Nach dem Push auf `main` ist die neue Liste automatisch online.

## Entwicklung
```sh
npm install
npm run lint   # ESLint
npm test       # node:test – prüft u. a. die Vokabelliste
```

## CI / Deploy
- `.github/workflows/ci.yml`: Lint + Test bei Push und Pull Request
- `.github/workflows/pages.yml`: Lint + Test, danach Deploy auf GitHub Pages (Push auf `main`)
- `.github/dependabot.yml`: wöchentliche Updates für npm und Actions
