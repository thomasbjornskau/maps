# Storbyregioner

Ti norske storbyregioner som plakat i 50 × 52 cm, etter mønster av SSBs egen
«Oslo og omegn». Kommunene rundt byen, farget etter hvor tett de henger sammen
med den. Last ned som PDF eller SVG.

Oslo, Bergen, Trondheim, Stavanger, Kristiansand, Tromsø, Ålesund, Bodø,
Hamar og Skien.

## Oppbygning

```
docs/                       nettstedet, publiseres med GitHub Pages
├── index.html
├── style.css
├── data/                   én pakke per region, pluss en indeks
└── js/
    ├── app.js              regionvelger, forhåndsvisning, nedlasting
    ├── poster.js           hele plakaten som SVG
    ├── pdf.js              PDF-en, lastes først når noen ber om den
    ├── logo.js, font.js    SSBs logo og Open Sans, delt med kommuneplakaten
    └── vendor/pdf.mjs      jsPDF + svg2pdf, buntet

build/
├── 00_hent.sh              pendlingstall fra SSB
├── felles.py               plakatens mål og generalisering
├── 01_avstand.py           korteste vei over land (brukt til sektorinndeling)
├── 02_regioner.py          førsteutkast til hvilke kommuner som er med
├── regioner.json           ← listene. Rett dem her.
├── 03_pakker.py            én datapakke per region
├── 04_reisetid.py          ekte kjøretid på veinettet, fra OSRM
├── qa_alle.mjs             bygger alle ti og teller avvik
├── test_kalibrering.py     dokumenterer at avstandsmodellen ikke holdt
├── test_plakat.mjs         bygger utvalgte plakater til fil
└── test_app.py             kjører appen i Chromium og kontrollerer PDF-en
```

Kommunegrenser, sjøflater og befolkningsrutenett deles med `../kommuneplakat`
og hentes ikke på nytt.

```bash
bash build/00_hent.sh
python build/01_avstand.py
python build/04_reisetid.py      # krever at router.project-osrm.org er åpnet
python build/02_regioner.py
python build/03_pakker.py
node build/qa_alle.mjs
python build/test_app.py
```

## Avgrensningen, og hvorfor den ble som den ble

Spørsmålet er hvilke kommuner som er «omegn». SSBs egen Oslo-plakat setter
grensen etter reisetid, og har sju tider trykt i kanten: Oslo–Gran 1t 05,
Oslo–Hønefoss 1t 20, Oslo–Sandefjord 1t 35 og fire til.

**Første forsøk var å regne reisetid fra avstand.** Det gikk dårlig. Mot de sju
tidene gir både luftlinje og korteste vei over land R² rundt 0,6 og bommer 14
minutter på det verste punktet: Hønefoss ligger 43 km unna og tar 80 minutter,
Sarpsborg ligger 78 km unna og tar 75.

**Forklaringen er at tidene er togtider** — én per banestrekning ut fra Oslo S.
Toget til Hønefoss går om Roa.

**Andre forsøk var pendling**, fra SSBs tabell 03321. Den traff 41 av
plakatens 42 kommuner, men tok med elleve til: Kongsvinger-korridoren og
Mjøsbyen.

**Det som står nå er ekte kjøretid på veinettet**, hentet fra OSRM på
OpenStreetMap-data (`build/04_reisetid.py`), mellom befolkningstyngdepunktene.
Den slår begge de andre:

| regel | antall | treff av 42 | mangler | for mye |
|---|---|---|---|---|
| pendlerandel ≥ 4,5 % | 52 | 41 | 1 | 11 |
| kjøretid ≤ 95 min | 46 | 40 | 2 | 6 |

**95 minutter er ikke valgt på slump.** Det er nøyaktig 1t 35, den ytterste
togtiden på referanseplakaten. De to kommunene regelen bommer på er Sandefjord
og Færder — 102 og 104 minutter med bil, men 1t 35 med tog. Grensen hans var
jernbanens.

Tre krav må være oppfylt:

1. Kjøretiden er under terskelen.
2. Minst 3 prosent av de sysselsatte arbeider i senteret. **Tid alene holder
   ikke:** Hamar ligger under 95 minutter fra hele Osloområdet og slukte 32
   kommuner. Pendlerkravet tar det ned til seks, og rører ikke Oslo.
3. Kommunen henger sammen med senteret gjennom andre kommuner som er med.

**Terskelen er ikke den samme overalt.** Tromsø får to kommuner på 95 minutter
og Bodø fire — i nord ligger omlandet rett og slett lenger unna. Tromsø har
derfor 160 minutter og Bodø 140. Terskelen trykkes på plakaten, så hver plakat
sier sin egen regel i stedet for å skjule den.

`build/regioner.json` er en **redigerbar liste**. Rettinger i `lagtTil` og
`fjernet` overlever en ny kjøring. Hamar, Løten og Stange er fjernet fra
Osloregionen, fordi Hamar er senter i sin egen region her.

## Filmen

`build/anim.mjs` skriver én SVG per rute, `build/film.sh` rasteriserer og setter
sammen. 28,6 sekunder, 1080 × 1350, Oslo → Bergen → Trondheim → Tromsø.

```sh
node build/anim.mjs && ./build/film.sh
```

Fire valg er verdt å si noe om:

**Regionen vokser utover, belte for belte.** Plakatens farge ER kjøretid, så
filmen viser nettopp det: byen først, så beltene utover mens telleren sier hva
fargen står for. Det er ikke pynt, det er plakatens eneste påstand, animert.

**Silhuetten morfes, ikke flatene.** Oslo har 45 kommuner og Bergen 11; de lar
seg ikke parre flate for flate. Men omrisset er én figur, og det er den man
kjenner igjen som «Oslo». Pakkene har derfor et `omriss`-felt, slått sammen med
shapely i `03_pakker.py`. Innmaten krysstoner under, der morfingen er på sitt
mest ugjenkjennelige, og lander på senterkommunen alene — ikke på hele kartet,
for da sto bildet ett øyeblikk ferdig før neste scene begynte på null igjen, og
det blinket var det eneste man så.

**Sjøen er ikke med**, mot første utkast. På plakaten blør den ut til alle fire
kanter og har ingen synlig kant. I filmen ligger kartet midt i ruta med hvitt
rundt, og da ble sjøen et blått rektangel som leses som en feil.

**4:5, ikke plakatens 25:26.** Filmen er sin egen gjenstand. 4:5 er det
høyeste formatet de sosiale flatene viser i full bredde, og høyden gir tittelen
sitt eget felt uten å stjele fra kartet.

Teksten fra plakaten er ikke med. Kildelinjen er 4,4 punkter; på 1080 piksler
bred film er den noen grå piksler. Det som ikke kan leses, skal ikke stå.

## Tittelen, kartet og navnene

Tre ting slåss om det samme arket, og rekkefølgen mellom dem er avgjort slik:

**Tekstspalten er smal med vilje.** SSBs egen plakat har en spalte på rundt 23
tegn. Den første versjonen her hadde linjer på 38 tegn, og tittelblokka la da
beslag på 196 × 192 mm — nesten fire tideler av arket i begge retninger. Alt
som blir bredere der, blir borte fra kartet. Spalten er nå 100 mm og blokka
150 × 176 mm. Bynavn som KRISTIANSAND får mindre tittelskrift framfor bredere
felt, og linjen som oppgir terskelen står i foten, sammen med kilde og metode,
der den ikke koster kartplass.

**Kartet løses, det gjettes ikke.** Kravene «så stort som mulig» og «la
tittelen stå fri» trekker hver sin vei. Løsningen er en trapp bygd av landets
egne punkter: for hver høyde ned fra arkets overkant, hvor langt til venstre
rekker landet? Trappa bygges én gang per plakat, og da kan spørsmålet «klarer
kartet tittelen ved denne målestokken?» besvares med et oppslag. Målestokken
settes ned i steg på 0,75 prosent til den går opp, så kartet krymper aldri mer
enn tittelen faktisk krever. Før dette lå Stavangers land rett under
tittelfeltet, og i Hamar spiste feltet Ringsaker.

**Alle navn skal fram.** Et kart der åtte av 45 kommuner står unavngitt er
ikke et kart leseren kan bruke. Hvert navn får tre forsøk i tur:

1. Befolkningstyngdepunktet, der navnet helst skal stå.
2. Andre punkter inne i **samme** kommune, i ring utover, med mindre skrift
   hvis det trengs. Kravet om at punktet ligger inne i kommunen er det som
   gjør flyttingen ærlig — et navn som sklir over på naboflata peker på feil
   kommune.
3. Fritt punkt utenfor, med hårtynn henvisningsstrek tilbake. Det er
   løsningen for småkommuner som Gjerdrum, Rælingen og Bokn, der flata rett
   og slett er mindre enn ordet.

Senteret settes først og viker aldri; det er plakatens emne. Kollisjonstesten
bruker etikettens faktiske rektangel — teksten henger under grunnlinjen, og et
folketall henger under igjen. Regnet som sentrert ble overlapp målt for lavt,
og navnene la seg oppå hverandre i Oslos kjerne selv om testen sa det var
klart.

Resultatet er 135 av 135 navn på de ti plakatene. `build/test_plakat.mjs`
teller dem.

## Fargen er sone, ikke folketall

Det er lett å tro at en koroplet må vise størrelse. Referanseplakaten gjør noe
annet og bedre: den farger konsentrisk utover fra sentrum. Nittedal med 26 000
er oransje, Fredrikstad med 84 000 er blek gul. Fargen sier hvor tett kommunen
henger sammen med byen; størrelsen står i stedet som tall ved navnet, og bare
for senteret og den innerste sonen.

Sonen er kjøretid: under 30 minutter, 30–60, 60–90 og over. Samme trinn på
alle ti plakatene, så de kan leses mot hverandre. Senteret er sin egen sone. Da
hviler både avgrensningen og fargen på samme målestokk, og den nøstede
sirkellegenden kan si hvor mange som bor i hvert belte. Hvert belte er navngitt
med sitt tidsintervall. Sirklene er ikke arealproporsjonale med tallene og skal
ikke leses som det — de er en snittegning av kartet.

Paletten er ColorBrewer YlOrRd.

Legenden sier «Folkemengde per belte». Tallene stiger ikke jevnt innover —
sone 3 i Osloregionen har færre innbyggere enn sone 4 — og det er riktig.
Hvert tall hører til sitt belte, ikke til summen innenfor.

Typografien er målt av referanseplakaten og regnet om til arkets millimeter:
tittelen 24 mm med grunnlinjer på 40 og 62 mm, brødteksten 7,6 mm med 11,2 mm
mellom linjene og 29,9 mm mellom avsnittene. Luften er ikke pynt — det er den
som skiller tittelfeltet fra kartet uten at det trengs en ramme.

## Forbehold

- **Reisetidsmerkene i kanten er tomme.** Tidene på referanseplakaten er
  togtider. Kjøretidene finnes nå, men et merke som sier «1t 35» uten å si om
  det er bil eller tog er verre enn ingen merke. De har plass i
  `regioner.json` under `tidsmerker`.
- **Kjøretiden måles mellom befolkningstyngdepunktene**, ikke mellom
  kommunesentrene. For en kommune med spredt bosetting er det et snitt, ikke
  en adresse.
- **Ferjer og vinterstengte veier.** OSRM regner på et bilveinett med ferjer
  som lenker, men uten rutetabell. Der ferja går to ganger om dagen, er den
  reelle reisetiden en annen.
- Antall kommuner som omkranser Oslo er lest av referanseplakaten til 42.
  Teksten på plakaten sier 43. Avviket er ikke oppklart.

## Kilder

| Hva | Hvem | Lisens |
| --- | --- | --- |
| Folkemengde per kommune | SSB, 1.1.2026 | CC BY 4.0 |
| Pendlingsstrømmer | SSB, tabell 03321, 2025 | CC BY 4.0 |
| Kommunegrenser og sjø | Kartverket, 2024 | CC BY 4.0 |
| Kjøretid på veinettet | OSRM på OpenStreetMap-data | ODbL |
| Fargeskala | ColorBrewer, Cynthia Brewer og Mark Harrower | Apache 2.0 |
| Open Sans | Steve Matteson | SIL OFL 1.1 |
| jsPDF, svg2pdf.js | James Hall, yWorks | MIT |
