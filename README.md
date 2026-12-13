# Topper-Atelier

Kuchen-Topper im Browser gestalten: Text setzen, Schrift und Farbe wählen,
Halter-Steg an- oder abschalten und als STL für den 3D-Druck speichern.
Alles läuft im Browser, ohne Server, ohne Anmeldung, ohne gespeicherte Daten.

Die Seite ist live unter **https://donnerkrawall.github.io/topper-atelier/**.

## Lokal starten

```bash
npm start        # http://localhost:3000
```

Für die Seite selbst ist keine Installation nötig. Schriften und Bibliotheken
liegen im Repo.

## Bauen

```bash
npm run build    # erzeugt dist/ für statisches Hosten
```

## Veröffentlichen

Ein Push auf `main` startet die GitHub Action. Sie baut `dist/` und lädt alles
nach GitHub Pages hoch. Der Ablauf steht in `.github/workflows/pages.yml`.

Schriften und Bibliotheken stammen aus einer festen Version von google/fonts
und aus den Paketen in `package-lock.json`. Mit `npm run assets` lassen sie sich
neu holen.

Andere Hoster und die rechtlichen Hinweise stehen in [HOSTING.md](HOSTING.md),
die Lizenzübersicht in [LICENSES.md](LICENSES.md).
