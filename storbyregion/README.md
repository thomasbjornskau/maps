# Storbyregioner

Åtte norske storbyregioner som plakat i 50 × 52 cm, etter mønster av SSBs egen
«Oslo og omegn». Kommunene rundt byen, farget etter hvor tett de henger sammen
med den. Last ned som PDF eller SVG.

Oslo, Bergen, Trondheim, Stavanger, Kristiansand, Tromsø, Ålesund og Bodø.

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
├── 01_avstand.py           korteste vei over land mellom kommunesentra
├── 02_regioner.py          førsteutkast til hvilke kommuner som er med
├── regioner.json           ← listene. Rett dem her.
├── 03_pakker.py            én datapakke per region
├── qa_alle.mjs             bygger alle åtte og teller avvik
├── test_kalibrering.py     avstandsmodellen mot kjøretidene på referanseplakaten
├── test_plakat.mjs         bygger utvalgte plakater til fil
└── test_app.py             kjører appen i Chromium og kontrollerer PDF-en
```

Kommunegrenser, sjøflater og befolkningsrutenett deles med `../kommuneplakat`
og hentes ikke på nytt.

```bash
bash build/00_hent.sh
python build/01_avstand.py
python build/02_regioner.py
python build/03_pakker.py
node build/qa_alle.mjs
python build/test_app.py
```

## Avgrensningen, og hvorfor den ble som den ble

Spørsmålet er hvilke kommuner som er «omegn». SSBs egen Oslo-plakat setter
grensen etter reisetid, og har sju tider trykt i kanten: Oslo–Gran 1t 05,
Oslo–Hønefoss 1t 20, Oslo–Sandefjord 1t 35 og fire til.

**Første forsøk var å regne reisetid fra avstand.** Det gikk dårlig, og tallene
viser hvorfor. Mot de sju tidene på plakaten gir både luftlinje og korteste vei
over land R² rundt 0,6 og bommer 14 minutter på det verste punktet:

| | luftlinje | over land | fasit |
|---|---|---|---|
| Hønefoss | 43 km | 42 km | 80 min |
| Sarpsborg | 78 km | 80 km | 75 min |

Hønefoss ligger nærmere enn Sarpsborg, men tar lengre tid. Ingen modell som
bare kjenner avstand kan forklare det.

**Forklaringen er at tidene er togtider.** De sju er én per banestrekning ut
fra Oslo S — Gjøvikbanen, Hovedbanen, Bergensbanen, Sørlandsbanen,
Vestfoldbanen, Østre linje, Østfoldbanen. Toget til Hønefoss går om Roa. Det er
et godt grep på en plakat, og det er ikke noe en avstandsmodell kan gjenskape.

**Avgrensningen bygger derfor på pendling** i stedet, fra SSBs tabell 03321:
andelen sysselsatte bosatt i en kommune som har arbeidssted i regionsenteret.
Det er samme tanke som et bo- og arbeidsmarked, og det er SSBs egne tall. Tre
krav må være oppfylt:

1. Pendlerandelen er over terskelen (5 prosent).
2. Kommunen ligger innenfor 150 km korteste vei over land. Uten dette kommer
   Nord-Fron med i Osloregionen på 6 prosent og 209 km — det er ukependling,
   ikke en forstad.
3. Kommunen henger sammen med senteret gjennom andre kommuner som er med.

**Men regelen gjenskaper ikke plakaten helt.** For Oslo treffer den 40 av 42
kommuner, og tar samtidig med tolv til: hele Kongsvinger-korridoren og
Mjøsbyen. SSBs plakat følger jernbanen utover og er tegnet redaksjonelt.

Derfor er `build/regioner.json` en **redigerbar liste**. Modellen gir et
utkast; rettinger føres inn i `lagtTil` og `fjernet` og overlever en ny
kjøring. Osloregionen er allerede rettet mot SSBs plakat: ni kommuner fjernet,
Kongsberg og Modum lagt til. Summen blir da 2 215 tusen mot plakatens 2 198 —
forskjellen er årgangen, 2026 mot 2025.

## Fargen er sone, ikke folketall

Det er lett å tro at en koroplet må vise størrelse. Referanseplakaten gjør noe
annet og bedre: den farger konsentrisk utover fra sentrum. Nittedal med 26 000
er oransje, Fredrikstad med 84 000 er blek gul. Fargen sier hvor tett kommunen
henger sammen med byen; størrelsen står i stedet som tall ved navnet, og bare
for senteret og den innerste sonen.

Her er sonen pendlerandelen: over 30, 15 og 7 prosent, og under. Senteret er
sin egen sone. Da hviler både avgrensningen og fargen på samme målestokk, og
den nøstede sirkellegenden kan si hvor mange som bor i hvert belte. Sirklene er
ikke arealproporsjonale med tallene og skal ikke leses som det — de er en
snittegning av kartet, og tallet står skrevet ved hvert belte.

Paletten er ColorBrewer YlOrRd.

Legenden sier «Folkemengde per belte». Tallene stiger ikke jevnt innover —
sone 3 i Osloregionen har færre innbyggere enn sone 4 — og det er riktig.
Hvert tall hører til sitt belte, ikke til summen innenfor.

Typografien er målt av referanseplakaten og regnet om til arkets millimeter:
tittelen 24 mm med grunnlinjer på 40 og 62 mm, brødteksten 7,6 mm med 11,2 mm
mellom linjene og 29,9 mm mellom avsnittene. Luften er ikke pynt — det er den
som skiller tittelfeltet fra kartet uten at det trengs en ramme.

## Forbehold

- **Reisetidsmerkene er tomme.** Tidene på referanseplakaten er togtider, og
  det finnes ingen kilde til dem i byggemiljøet: alle rutetjenester er stengt
  av nettverksinnstillingene. Et forsøk på å nå Enturs reiseplanlegger ble
  stoppet av en automatisk sikkerhetssjekk. Merkene har plass i
  `regioner.json` under `tidsmerker` og tegnes så snart de fylles ut.
  Tider skal ikke gjettes.
- **Tromsø og Ålesund har ingen jernbane.** Får de merker, må merkene si
  hvilken reisemåte de gjelder.
- **Vannstraffen i avstandsmodellen er ikke validert.** Oslo-plakaten har ingen
  kryssing av betydning, så det finnes ingen målepunkter. Den betyr mest for
  Bergen, Ålesund, Tromsø, Bodø og Stavanger. Modellen brukes bare som
  avstandssperre på 150 km, ikke til å sette tider.
- **Kristiansand og Bergen strekker seg langt** med dagens terskel — Valle og
  Bygland opp Setesdal, Voss og Ulvik innover. Det gir mye tom plass på arket.
  Juster terskelen per region i `regioner.json`.
- Antall kommuner som omkranser Oslo er lest av referanseplakaten til 42.
  Teksten på plakaten sier 43. Avviket er ikke oppklart.

## Kilder

| Hva | Hvem | Lisens |
| --- | --- | --- |
| Folkemengde per kommune | SSB, 1.1.2026 | CC BY 4.0 |
| Pendlingsstrømmer | SSB, tabell 03321, 2025 | CC BY 4.0 |
| Kommunegrenser og sjø | Kartverket, 2024 | CC BY 4.0 |
| Fargeskala | ColorBrewer, Cynthia Brewer og Mark Harrower | Apache 2.0 |
| Open Sans | Steve Matteson | SIL OFL 1.1 |
| jsPDF, svg2pdf.js | James Hall, yWorks | MIT |
