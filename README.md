# Bokloggen

Personlig app (PWA) for å registrere bøkene jeg leser. Ingen byggesteg, ingen avhengigheter: ren HTML, CSS og JavaScript.

## Slik fungerer den

- **På nattbordet** – bøker du leser nå. Trykk **Ny bok**, ta bilde av forside, bakside og kolofonsiden. Claude leser av tittel, forfatter, språk, original tittel, originalspråk og utgivelsesår. Du sjekker, legger inn antall sider og hvor du fikk boken (Bibliotek/Kjøpt/Lånt/Gave).
- **Sitater** – ta bilde av en side, dra fingeren over setningen, skriv egne tanker. Teksten skrives av i bakgrunnen.
- **Ryggen** – ta bilde av ryggen når du registrerer boken, eller senere fra boksiden ("Ta bilde av ryggen"). Dra en ramme rundt ryggen; bildet roteres automatisk hvis boken lå flatt. Bøker med ryggbilde vises med den ekte ryggen i bokhylla.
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

## Data og lagring

Som standard lagres alt lokalt i nettleseren (IndexedDB). Du kan i stedet koble appen til et **privat GitHub-repo**, så ligger ingen bokdata på telefonen.

### Koble til GitHub

1. Opprett et **privat** repo (f.eks. `bokloggen-data`) med README. Ikke bruk app-repoet: det kan bli offentlig hvis appen hostes på GitHub Pages.
2. GitHub → Settings → Developer settings → Fine-grained personal access tokens → Generate new token.
   - Repository access: *Only select repositories* → velg repoet.
   - Repository permissions → **Contents: Read and write**.
   - Velg lengst mulig utløpsdato (maks ett år). Når tokenet utløper, må du lage et nytt og koble til igjen.
3. I appen: tannhjulet → Lagring → lim inn `eier/repo` og tokenet → *Koble til GitHub*.
4. Ligger det data på telefonen, tilbyr appen å flytte det til GitHub og slette det fra telefonen.

Appen nekter å koble til offentlige repoer.

### Hvordan det virker

- Repoet får `books.json`, `wishes.json`, `quotes.json` (én post per linje, så git-historikken er lesbar) og `images/<id>.jpg` for sitatbilder.
- Appen henter alt ved oppstart og holder det bare i minnet. Hver endring lagres som en commit via GitHub API. Det tar ca. ett sekund, og appen viser «Lagrer …».
- Endrer du fra to enheter samtidig, henter appen siste versjon og legger endringen din oppå. Når du åpner appen igjen, hentes endringer fra andre enheter.
- Appen krever nett i dette oppsettet. Token og repo-navn (og API-nøkkelen til AI) ligger i nettleseren på telefonen, ellers ingenting.
- «Koble fra GitHub» lar dataene ligge i repoet.

### Sikkerhetskopi og eksport

Tannhjulet har sikkerhetskopi (JSON), gjenoppretting fra fil og eksport til CSV (Excel). Gjenoppretting skriver til den lagringen som er aktiv, så en importfil kan lastes rett inn i GitHub.

### Teste synk lokalt

`python tools/mock-github.py` starter en etterligning av GitHub-API-et på port 5174 (token `test-token`, repo `test/data`). Ingen ekte konto trengs.

## Filer

| Fil | Innhold |
| --- | --- |
| `index.html`, `styles.css` | Skall og stil |
| `app.js` | Alle sider og logikk |
| `ai.js` | Kall til Anthropic API (leser bilder) |
| `db.js` | Lagringsfasade: velger lokal eller GitHub |
| `store-local.js` | Lagring i IndexedDB |
| `store-github.js` | Lagring i privat GitHub-repo |
| `tools/mock-github.py` | Test-etterligning av GitHub-API-et |
| `img.js` | Nedskalering og utklipp av bilder |
| `sw.js`, `manifest.webmanifest` | Offline og installasjon |
