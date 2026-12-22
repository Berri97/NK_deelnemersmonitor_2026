# NK Allround & Sprint 2026 – deelnemersmonitor mannen

Uitbreiding van het bestaande dashboard. Nulmeting: 20 december 2026 16:48 CET, 58 inschrijvingen (50 bevestigd, 8 onbevestigd), inclusief reserves. De officiële KNSB-lijsten blijven leidend.

## Belangrijk: eerst de echte bron valideren

De openbare KNSB-pagina's zijn dynamische webapplicaties. De live browserverbinding was in de ontwikkelomgeving geblokkeerd. De parser is getest met gesimuleerde tabellen, **niet** met de actuele KNSB-DOM. Hij accepteert alleen expliciete, herkenbare kolommen en statussen. Bij een afwijkende bronstructuur stopt de controle veilig. Mogelijk moeten de kolomaliassen, statusattributen of extractie in `scripts/parse.mjs` worden aangepast aan de echte pagina. Raad geen statussen op basis van kleuren. De proefmodus maakt diagnosebestanden en screenshots; hij schrijft nooit naar `public/data.js` of `snapshots/`.

## GitHub installeren

1. Maak een nieuwe repository, bijvoorbeeld `nk-deelnemersmonitor-2026`. Kies bewust openbaar of privé; een openbare repository/Pages-site maakt ook de opgeslagen deelnemersgegevens en historie openbaar. Voor privé-repositories kunnen Pages-beschikbaarheid en Actions-minuten afhangen van het abonnement. Publiceer alleen als dat passend is.
2. Pak de zip uit. Upload **alle** inhoud van de map `nk-monitor`, inclusief de verborgen map `.github`, naar de hoofdmap van de repository (standaardbranch). Gebruik bij voorkeur Git of GitHub Desktop. Voorbeeld met een nieuwe, lege repository:

   ```bash
   cd nk-monitor
   git init -b main
   git add .
   git commit -m "NK deelnemersmonitor met nulmeting"
   git remote add origin https://github.com/JOUW-ACCOUNT/JOUW-REPO.git
   git push -u origin main
   ```

3. GitHub → Settings → Pages → Build and deployment → Source: **GitHub Actions**. Controleer dat Actions toegestaan zijn en dat de workflow naar de standaardbranch mag schrijven (geen branchregel die de bot blokkeert).
4. GitHub → Actions → NK deelnemersmonitor → Run workflow → kies **probe**. Dit test beide bronnen tweemaal en maakt een artifact `broncontrole-...`. Bij een fout blijft de nulmeting ongewijzigd. Download het artifact en bekijk de screenshots, tabel-JSON, requests en foutmelding. Bij succes: controleer `result.json` handmatig tegen beide officiële lijsten (namen, aantallen, statussen, reserveposities, ook afmeldingen). Een technisch geslaagde parse is geen garantie dat de bron compleet is.
5. Pas zo nodig de parser aan en herhaal de proef. Start pas na verificatie een workflow met **update**. Dit schrijft de nieuwe stand en historie naar Git en publiceert de site. De Pages-link staat in de deployment.
6. Schakel daarna de automatische controles in: Settings → Secrets and variables → Actions → Variables → New repository variable. Naam `NK_MONITOR_ENABLED`, waarde `true`. De workflow is geprogrammeerd voor elke vijf minuten van 20 t/m 28 december 2026 (Nederlandse tijd; GitHub kan vertragen of runs overslaan). Zet de variabele op `false` om de geplande monitoring te stoppen. De cron blijft jaarlijks bestaan, maar de datumcontrole voorkomt bronophaling buiten de genoemde periode. Handmatige runs blijven mogelijk.

## Lokaal gebruiken (Mac)

Serveer de map `public` lokaal via HTTP (bijvoorbeeld `python3 -m http.server 8000 --directory public` vanuit de hoofdmap en open `http://localhost:8000`). De ES-modules vereisen HTTP; rechtstreeks openen via `file://` wordt niet ondersteund. Dit is geen automatische lokale broncontrole. Voor een proef met Node.js 22+ en internet:

```bash
npm install
npx playwright install chromium
npm test
npm run probe
```

Bekijk `diagnostics/`. Na verificatie kun je `npm run update` uitvoeren en de lokale HTML herladen. De automatische planning en publicatie gebeuren via GitHub, niet via je browser. Een gehost dashboard ververst zijn data elke minuut, zonder de filters te resetten.

## Registratie en veiligheid

- `public/data.js`: actuele stand, laatste geslaagde meting, laatste poging, status en cumulatief logboek. Het dashboard toont deelnemers/reserves apart en markeert metingen ouder dan 15 minuten.
- `snapshots/`: onveranderde nulmeting plus een JSON-bestand per succesvolle controle. De Git-geschiedenis bewaart de versies. De snapshot bevat de stand en wijzigingen van die meting; het volledige logboek staat in `data.js`.
- `scripts/model.mjs`: vergelijking per onderdeel en genormaliseerde naam. Nummerwijzigingen worden apart gelogd. Geen bron-ID beschikbaar in de nulmeting; naamscorrecties kunnen als verdwenen + nieuw verschijnen. Dubbele namen of nummers worden geweigerd.
- `scripts/parse.mjs`: herkent expliciete kolommen, mannelijke categoriecodes en statuslabels (tekst of attributen); reservepositie moet eenduidig zijn. Geen kleurinterpretatie. Bij een expliciete reservekolom betekent een lege cel geen reserve. Dit moet in de proef tegen de bron worden gecontroleerd.
- `scripts/update.mjs`: leest beide bronnen onafhankelijk tweemaal. Bij verschil, lege lijst, onbekende status, herkenbare paginering, dubbele identiteit of minder dan 80% overlap met de vorige lijst wordt de hele meting geweigerd. Geen gedeeltelijke update. Bij meer dan 50% groei wordt eveneens geweigerd. Bij fout blijft de laatste succesvolle stand behouden en wordt de foutstatus opgeslagen. Bij een installatiefout of GitHub-uitval kan alleen de verouderingsmelding verschijnen. De drempels zijn veiligheidskeuzes, geen KNSB-regels; bij grote echte wijzigingen is handmatige controle en eventuele aanpassing nodig.
- `removed` betekent niet meer zichtbaar op de bronlijst, niet automatisch afgemeld. Een expliciete afmelding telt als `withdrawn`. Meerdere gewijzigde velden bij één schaatser tellen als meerdere logboekregels. Identieke vervolgmetingen geven geen dubbele mutaties.
- Het geregistreerde tijdstip is detectietijd, niet het werkelijke KNSB-mutatiemoment. Tussentijdse wijzigingen kunnen worden gemist. De deadline uit de nulmeting is statisch en wordt niet automatisch gecontroleerd. De parser kan niet alle denkbare vormen van onvolledige brondata herkennen.
- De workflow gebruikt een seriële concurrency-groep en commit de data voordat Pages wordt gepubliceerd. De vijfminutenplanning is best effort; GitHub Actions kan vertraagd worden en privé-repositories kunnen hun minutenlimiet bereiken. Iedere run installeert een browser; controleer de kosten/minuten. Verlaag desgewenst de frequentie in `.github/workflows/monitor.yml`.

## Uitgevoerde tests

`npm test`: 12 tests geslaagd (nulmeting, wijzigingen, deduplicatie, afmeldingen, reserveposities, onafhankelijke onderdelen, parser met gesimuleerde tabel, foutafhandeling). De tests gebruiken de onveranderde nulmeting, zodat ze na nieuwe metingen blijven slagen. Chromium: 9 controles op een inline kopie van de dashboardbestanden geslaagd, inclusief filters en aantallen. De echte KNSB-pagina's en de GitHub-workflow/Pages-deployment zijn niet end-to-end geverifieerd. De repository is niet aangemaakt of gepubliceerd.

## Lotingsdeadline 24 december 2026

Vanaf 17:00 Nederlandse tijd (16:00 UTC) worden de vier rankings, hun historie tot de vastgezette meting en Excel-export permanent bewaard in `window.NK_DATA.drawLock`. Dit is de laatste geldige, afgeronde bronmeting strikt vóór de deadline, geen officiële lotingsuitslag. Bij een vertraagde run of bronfout worden de opgeslagen succesvolle snapshots geraadpleegd; ontbreekt een geldige snapshot, dan zijn ranking en export geblokkeerd terwijl de deelnemersmonitor doorloopt. Het werkelijke meetmoment blijft zichtbaar. Actuele afmeldingen, doorgeschoven reserves en detecties na de deadline staan afzonderlijk; de ranking wordt niet herberekend.

Handmatig: Actions → NK deelnemersmonitor → Run workflow → main → `freeze` (vanaf 17:00). Deze actie leest geen KNSB-bron en kan een bestaande lock niet overschrijven. `update` blijft deelnemers bijwerken, `probe` schrijft niets. Controleer de vastgezette stand tegen de officiële loting. De workflow plant controles op minuut 0, 25 en 50 op 22/23 december, iedere 5 minuten op 24 december vóór 17:00, iedere 15 minuten daarna t/m 28 december. GitHub kan geplande runs vertragen. `NK_MONITOR_ENABLED=true` blijft vereist. Testbranch en PR voeren alleen `npm test` en syntaxchecks uit; geen bronopvraag of publicatie.

### Afmeldstatus na loting

De deelnemerslijst toont `Afgemeld na loting` met het detectietijdstip als de meest recente expliciete statuswijziging naar afgemeld vanaf 24 december 17:00 CET is gedetecteerd. De aparte filter en teller zijn een subset van alle afmeldingen, niet extra deelnemers. In de vastgezette ranking verschijnt hetzelfde actuele label naast de oorspronkelijke status, zonder posities, groepen, bronstatus of Excel-export te wijzigen. Een nieuw aangetroffen rijder die al afgemeld is, een verdwenen bronrij of een afmelding zonder bekende statusovergang wordt niet als afmelding na loting geclassificeerd. Detectietijd is niet het daadwerkelijke afmeldmoment; een overgang tussen twee metingen kan vóór de loting hebben plaatsgevonden.
