# Mitmachen

## Commit-Nachrichten

Alle Commits folgen [Conventional Commits 1.0.0](https://www.conventionalcommits.org/de/v1.0.0/):

```
<typ>(<optionaler bereich>): <kurze beschreibung>

<optionaler text>

<optionale footer>
```

| Typ | Wofür |
|---|---|
| `feat` | neue Funktion im Spiel |
| `fix` | Fehlerbehebung |
| `docs` | nur Dokumentation |
| `test` | Tests hinzufügen oder ändern |
| `ci` | CI-/Deploy-Workflows |
| `build` | Abhängigkeiten, `package.json` |
| `refactor` | Umbau ohne Verhaltensänderung |
| `style` | Formatierung, keine Logik |
| `chore` | Sonstiges, z. B. Vokabelliste aktualisieren |

Beispiele:

```
feat(monster): Monster schlagen Haken
fix(ci): npm test unter Node 22
chore(vokabeln): Unit 3 ergänzt
```

- Beschreibung im Imperativ bzw. kurz und klein geschrieben, ohne Punkt am Ende, max. ~72 Zeichen.
- Inkompatible Änderungen: `!` nach dem Typ (`feat!: …`) oder Footer `BREAKING CHANGE: …`.
- Dependabot ist so eingestellt, dass seine Commits `build(deps)` bzw. `ci(deps)` heißen.
