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
6. Schakel daarna de automatische controles in: Settings → Secrets and variables → Actions → Variables → New repository variable. Naam `NK_MONITOR_ENABLED`, waarde `true`. De workflow is geprogrammeerd voor wisselende intervallen van 20 t/m 28 december 2026 (zie Planning hieronder) (Nederlandse tijd; GitHub kan vertragen of runs overslaan). Zet de variabele op `false` om de geplande monitoring te stoppen. De cron blijft jaarlijks bestaan, maar de datumcontrole voorkomt bronophaling buiten de genoemde periode. Handmatige runs blijven mogelijk.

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

## Handmatige start loting

24 december 17:00 CET is uitsluitend de geplande tijd. De wedstrijdstatus is Voor loting zolang geen start-draw is uitgevoerd; ook na 17:00 blijft de ranking dynamisch. De scheidsrechter controleert beide officiële bronlijsten, kopieert de exacte meting-ID uit de monitor en kiest Actions → NK deelnemersmonitor → Run workflow → main → start-draw, met checked_at gelijk aan die ID. De actie vraagt geen live bron op, weigert een mislukte, gewijzigde of meer dan 15 minuten oude meting en bewaart de vier rankings, historie, bronstand en Excel als versie 1. Wacht op succesvolle publicatie en controleer Geloot vóór je begint te loten. De geregistreerde starttijd is het moment van de geslaagde vastzetactie, niet het moment van de klik. Een tweede start wordt geweigerd.

De monitor blijft actuele deelnemers en officiële reserveposities volgen. Vanaf de opgeslagen starttijd worden expliciete afmeldingen als Afgemeld na loting weergegeven. De werkelijke afmeldtijd kan eerder zijn. Een verdwenen rijder of een nieuw aangetroffen reeds afgemelde rijder is geen getimede afmelding. De ranking wijzigt niet automatisch.

### Correctie door scheidsrechter

Alleen de repository-eigenaar (standaard) of GitHub-accounts in de komma-gescheiden repositoryvariabele NK_REFEREE_ACTORS mogen start-draw of correct-withdrawal uitvoeren. Beide GitHub actor-identiteiten worden gecontroleerd; geen schrijfmogelijkheid op de publieke site. De workflow draait alleen op main. Houd de lijst van repositorybeheerders en schrijfrechten beperkt; een beheerder kan immers ook de code aanpassen.

Kies correct-withdrawal, onderdeel, actueel wedstrijdnummer, exacte ISO-detectietijd uit de tabel en een korte openbare zakelijke reden (geen medische of persoonlijke details). Met status wordt uitsluitend deze afmelding als vóór loting verwerkt; de bronstatus en ranking blijven intact. Met ranking wordt daarnaast een expliciete nieuwe rankingversie opgebouwd uit de vorige vastgezette bronstand, niet uit de actuele deelnemerslijst. Optioneel kan een specifiek officieel doorgeschoven reserve worden opgenomen (promote_number); nooit automatisch een reserve kiezen. Controleer resterende reserveposities en officiële indeling handmatig; andere latere bronwijzigingen worden niet meegenomen. De originele versie 1 en alle tussenversies blijven in data.js en Git bewaard; versie 1 blijft ook downloadbaar. De actuele Excel volgt de gekozen rankingversie. Het logboek bewaart actor, reden, tijd en versie; de correctie geldt uitsluitend voor de gekozen afmelding, niet voor een volgende afmelding na herbevestiging. Dubbele correcties worden geweigerd (status kan eenmaal worden uitgebreid naar ranking). Een foutieve beslissing vereist een gecontroleerde Git-correctie; geen resetknop.

### Planning

22/23 december: minuut 0, 25, 50. 24 december: elke vijf minuten zolang Voor loting; na start-draw worden de extra vijfminutenruns overgeslagen en wordt alleen op kwartieren gelezen. Vanaf 25 t/m 28 december kwartiercontroles; daarna geen geplande bronopvraag. GitHub kan runs vertragen, overslaan of wachtrijen vervangen; de planning is best effort. NK_MONITOR_ENABLED=true blijft vereist. Testbranch/PR voert uitsluitend fixturetests en syntaxchecks uit; geen bronopvraag of publicatie.
