# Uitbreiding NK-deelnemersmonitor — ranking groepsindeling

Doelrepository: `Berri97/NK_deelnemersmonitor_2026`, hoofdbranch `main`. De uitbreiding is afgestemd op de bestaande mappen `public`, `scripts`, `snapshots`, `test` en `.github/workflows`.

## Installatie met GitHub Desktop / terminal (aanbevolen)

1. Download en pak dit ZIP-bestand uit. Zorg dat je de bestaande repository lokaal hebt (GitHub Desktop: Clone repository). Haal eerst de nieuwste wijzigingen op.
2. Open een terminal in de uitgepakte map `nk-ranking-uitbreiding` en voer uit:

   ```sh
   node install.mjs "/pad/naar/NK_deelnemersmonitor_2026"
   ```

   Gebruik Node.js 22 of hoger. Het installatieprogramma controleert de structuur, voegt zeven bestanden toe en wijzigt alleen `public/index.html` (twee verwijzingen). Het overschrijft geen bestaande brondata, workflow, CSS, app-code of snapshots. Het weigert afwijkende bestaande uitbreidingsbestanden te overschrijven.
3. Open de repository in een terminal en voer `npm test` uit. Controleer `git diff` en `git status` (verwacht: index.html + zeven nieuwe bestanden).
4. Commit en push naar `main` via GitHub Desktop of Git. Haal eventuele tussentijdse botcommits eerst op; gebruik geen force push.
5. Open [Actions](https://github.com/Berri97/NK_deelnemersmonitor_2026/actions), kies **NK deelnemersmonitor**, klik **Run workflow**, selecteer `main` en modus `update`. `probe` publiceert niets. De bestaande automatische workflow kan de nieuwe versie ook publiceren bij een volgende succesvolle geplande run. Controleer de deployment en de website.

## Installatie via GitHub-webinterface (zonder terminal)

- Open [public](https://github.com/Berri97/NK_deelnemersmonitor_2026/tree/main/public). Upload de vijf bestanden uit de map `public` van dit pakket via **Add file → Upload files**. Commit de toevoeging.
- Open [test](https://github.com/Berri97/NK_deelnemersmonitor_2026/tree/main/test). Upload beide testbestanden uit de map `test` en commit.
- Open `public/index.html` en kies Edit. Voeg direct vóór `</head>` toe:

  ```html
  <link rel="stylesheet" href="ranking.css">
  ```

  Voeg direct vóór `</body>`, na de bestaande `data.js` en `app.js`, toe:

  ```html
  <script type="module" src="ranking-view.mjs"></script>
  ```

  Commit naar `main`. Voer vervolgens de workflow uit zoals hierboven. Het is niet nodig de bestaande workflow te vervangen.

## Werking

- Vaste rankingtijden uit vier Excel-werkbladen: M500A, M5000A, M500S en M1000S. 116 rijen (28+28+30+30). De oorspronkelijke Excel-positie en reserveplaats blijven in `rankings-data.mjs` bewaard; relatienummers zijn niet gepubliceerd.
- Koppeling per onderdeel op wedstrijdnummer én naam. Bij hernummering alleen een unieke exacte genormaliseerde naam als fallback; bij geen match geen tijd toekennen. Nieuwe rijders zonder tijd zijn zichtbaar. Geen automatische Vantage-ophaling.
- Deelnemers op tijd, gelijk gereden tijden delen een positie (competition ranking, bijvoorbeeld 3, 3, 5). Dit wijkt voor de gelijke 39.22 op Allround 500 m af van de opeenvolgende Excel-posities. Ontbrekende tijden krijgen geen positie. Reserves staan op actuele officiële reservepositie; niet op tijd.
- Expliciet afgemelde rijders en rijders die niet meer op de bronlijst staan worden afzonderlijk weergegeven. Een reserve schuift uitsluitend door wanneer de KNSB-bron hem als deelnemer toont. Geen automatische aanvulling tot een bepaald aantal rijders.
- Voorlopige ranking vóór sluiting; na sluiting wacht de status op een geslaagde bronmeting ná de deadline. De bronstatus blijft leidend. Onbevestigde rijders blijven zichtbaar met * en vereisen controle. Deadline: 22 december 2026 20:00 CET, bevestigd in het Infobulletin OK NK Allround & Sprint. De code gebruikt de bestaande `data.deadline` (statisch in de monitor), niet een tweede hardcoded deadline.
- De ranking leest de door de bestaande monitor gepubliceerde `window.NK_DATA`. De browser controleert iedere vijf seconden of de bestaande app nieuwe data heeft geladen (app vernieuwt data.js iedere minuut). Geen extra verzoeken aan de KNSB of extra GitHub Actions. De bestaande broncontrole bewaart laatst geldige gegevens bij fouten; de ranking valideert data en toont waarschuwingen bij fouten/veroudering. De huidige workflow draait tot 28 december en vereist `NK_MONITOR_ENABLED=true` voor geplande runs.
- Wijzigingshistorie per afstand wordt gereconstrueerd uit het bestaande persistente logboek met before/after. Alle gewijzigde posities (ook indirect verschoven rijders) worden getoond. Historie betreft detectietijd, geen werkelijk mutatiemoment. Logregels zonder before/after kunnen niet worden gereconstrueerd.
- Download Excel genereert lokaal een echte `.xlsx` met vier werkbladen, status, datum, baan, reserves, afmeldingen, ontbrekende bronrijders en historie. Tijden en datums als tekst om bronnotatie te bewaren; geen externe bibliotheken of CDN. Dit is een nieuw overzicht, geen automatische wijziging van de oorspronkelijke Excel-opmaak.
- Mobiel: keuzelijst en downloadknop over de volle breedte, tabel horizontaal scrollbaar zodat geen kolommen verdwijnen.
- De ranking is een hulpmiddel voor de groepsindeling, niet de officiële loting of startlijst. Geen groepsgrootte of ritindeling automatisch afleiden.

## Testen

`node --test test/ranking.test.mjs` bevat acht tests op alle vier afstanden, tijdnotatie, gelijke tijden, deadline, onbevestigde rijder, afmelding/promotie, reservevolgorde, historie, ontbrekende rijder, hernummering, bronfouten en Excel-export. De fixture is gebaseerd op de aangeleverde bestanden en de op 21 december 22:42 CET gelezen bronstatus. De export is lokaal geopend en gecontroleerd. De live GitHub-publicatie is niet getest: GitHub weigerde het aanmaken van een branch met HTTP 403.

De installatie is tweemaal getest op een lokale teststructuur (idempotent; brondata ongewijzigd). De browserproef kon niet worden uitgevoerd doordat lokale HTTP-navigatie in de testomgeving door een beheerbeleid werd geblokkeerd. Mobiele CSS is aanwezig, maar de visuele weergave en live deployment moeten nog in GitHub Pages worden gecontroleerd.
