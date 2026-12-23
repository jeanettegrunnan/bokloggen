# Bokloggen

Personlig app (PWA) for å registrere bøkene jeg leser. Ingen byggesteg, ingen avhengigheter: ren HTML, CSS og JavaScript.

## Slik fungerer den

- **På nattbordet** – bøker du leser nå. Trykk **Ny bok**, ta bilde av forside, bakside og kolofonsiden. Claude leser av tittel, forfatter, språk, original tittel, originalspråk og utgivelsesår. Du sjekker, legger inn antall sider og hvor du fikk boken (Bibliotek/Kjøpt/Lånt/Gave).
- **Sitater** – ta bilde av en side, dra fingeren over setningen, skriv egne tanker. Teksten skrives av i bakgrunnen.
- **Ferdig** – gi karakter 1–10 og skriv tanker. Dato og klokkeslett lagres, og boken flyttes til **Bokhylle**.
- **Ønsker** – lag en leseliste manuelt eller ved å ta bilde av boken.
- **Innsikt** – statistikk: bøker, sider, sider/dag, dager/bok, karakterer, kilder, språk, oversatte bøker, forfattere og rekorder.

Dager brukt = kalenderdager fra start til ferdig, begge dager medregnet (starter og avslutter du samme dag er det 1 dag). Sider per dag = antall sider ÷ dager.

## Kjøre lokalt

```powershell
python -m http.server 5173
```

Åpne <http://localhost:5173>. Kamera og installasjon på hjemskjermen krever HTTPS (localhost regnes som trygt).

## Bruke den på telefonen

Legg mappen på en statisk HTTPS-vert (f.eks. GitHub Pages, Netlify eller Cloudflare Pages), åpne adressen på telefonen og velg «Legg til på hjemskjerm». Alle stier er relative, så den virker også under en undermappe.

## API-nøkkel

Bilder leses av Claude via Anthropic API. Du trenger en API-nøkkel fra en egen konto i Anthropic Console (betalt per bruk, ikke det samme som en Claude-chat-konto). Legg den inn i appen under tannhjulet. Nøkkelen lagres bare i nettleseren på telefonen din, og bildene sendes til Anthropic når de leses. Uten nøkkel kan du fylle ut alt for hånd.

Modell kan byttes i innstillinger (Sonnet 5.6 som standard, Haiku 5.5 er rimeligere).

## Data

Alt lagres lokalt i nettleseren (IndexedDB). Ta sikkerhetskopi under tannhjulet, spesielt før du bytter telefon eller rydder nettleserdata. Du kan også eksportere til CSV (Excel).

## Filer

| Fil | Innhold |
| --- | --- |
| `index.html`, `styles.css` | Skall og stil |
| `app.js` | Alle sider og logikk |
| `ai.js` | Kall til Anthropic API (leser bilder) |
| `db.js` | Lagring i IndexedDB |
| `img.js` | Nedskalering og utklipp av bilder |
| `sw.js`, `manifest.webmanifest` | Offline og installasjon |
