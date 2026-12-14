# Seite veröffentlichen

Die Seite ist fertig für statisches Hosten: alles läuft im Browser, es gibt
keinen Server, keine Datenbank und keine Anmeldung.

## Was hochladen

```bash
npm run build
```

Das erzeugt den Ordner `dist/`. Nur dieser Ordner kommt ins Netz
(`index.html`, `assets/`, `fonts/`, `vendor/`, `LICENSES.md`).

## Wohin

| Hoster | Kostenlos | Gewerblich erlaubt | Wie |
| --- | --- | --- | --- |
| GitHub Pages | ja | nein (nur private/projekthafte Seiten) | Repo `donnerkrawall/topper-atelier`, Push auf `main` baut und veröffentlicht |
| Vercel | ja (Hobby) | nein, dafür Pro nötig | Im Dashboard „Add New… Project“ → Ordner `dist` hineinziehen |
| Netlify | ja | ja | app.netlify.com/drop → Ordner `dist` hineinziehen |
| Cloudflare Pages | ja | ja | „Upload assets“ → Ordner `dist` hineinziehen |

Alle drei geben nach dem Hochladen eine Adresse wie
`https://topper-atelier.vercel.app`. Diese Adresse an die Tante schicken, sie
kann sie an Freunde weitergeben.

Vercel Hobby ist laut Nutzungsbedingungen nur für privaten, nicht gewerblichen
Gebrauch. Sobald über die Seite Geld verdient wird, braucht Vercel den Pro-Plan
(20 USD/Monat) oder man nimmt Netlify/Cloudflare.

## Rechtliches

- **Keine Daten:** Die Seite speichert nichts und sendet nichts. Der STL wird
  im Browser berechnet. Keine Cookies, kein Login, keine Analyse, keine
  Schriftarten von Google. Darum ist kein Cookie-Banner nötig.
- **Schriften:** Alle sechzehn Schriften sind unter der SIL Open Font License 1.1
  frei, auch für gewerbliche Nutzung. Copyright und Lizenztexte liegen unter
  `fonts/licenses/` und werden mit hochgeladen.
- **Bibliotheken:** three.js und opentype.js (MIT), earcut (ISC). Lizenztexte
  liegen unter `vendor/licenses/`.
- **Impressum:** Pflicht nur für geschäftsmäßige Angebote (§ 5 DDG). Eine
  private Seite für Familie und Freunde braucht keins. Wer die Seite später
  gewerblich betreibt, braucht Impressum und Datenschutzerklärung.
- **Server-Logs:** Der Hoster sieht beim Aufruf die IP-Adresse. Für eine private
  Seite ist das unkritisch. Bei gewerblicher Nutzung einen
  Auftragsverarbeitungsvertrag beim Hoster abschließen (Vercel bietet ihn für
  Pro, Cloudflare und Netlify ebenfalls).

Diese Hinweise sind keine Rechtsberatung.
