# Kommuneplakat

Velg en kommune og last ned en plakat i 50 × 70 cm som PDF eller SVG. Plakaten viser
hvor folk bor, tegnet fra SSBs befolkningsrutenett som myke tetthetsbånd, med
kommuneomriss, sjø, grensestreker mellom nabokommunene, delområder,
befolkningspyramide og folketall tilbake til 1951.

Laget for at hver ordfører skal kunne hente plakaten for sin egen kommune.
Alle 357 kommuner virker.

## Struktur

```
docs/                       ← nettstedet (GitHub Pages peker hit)
├── index.html, style.css
├── js/
│   ├── app.js              kommunevelger, forhåndsvisning, nedlasting
│   ├── poster.js           setter sammen plakaten og plasserer grafene
│   ├── density.js          rutenett → tetthetsflate → konturbånd
│   ├── blur.js             gaussisk glatting (tre bokspass, massebevarende)
│   ├── charts.js           paletter, pyramide, folketall, delområder, forklaring
│   ├── pdf.js              PDF-en, lastes først når noen ber om den
│   ├── logo.js             SSBs logo, uendret fra SSBs komponentbibliotek
│   ├── font.js             Open Sans, nedkortet, til innbygging i PDF-en
│   └── vendor/             d3-contour, d3-array, og jsPDF + svg2pdf buntet
└── data/
    ├── kommuner.json       lista til nedtrekksmenyen
    └── kommune/<knr>.json  én pakke per kommune, 357 stykker

build/                      ← byggeskript, publiseres ikke
├── 00_hent.sh              henter det som kan hentes automatisk
├── felles.py               plakatens utsnitt og generalisering, delt av stegene
├── 01_geo.py               omriss, naboskap, nabogrenser, sjø, bydel/delområde
├── 02_pakker.py            én datapakke per kommune
├── 03_font.py              Open Sans → faste snitt, nedkortet, base64
├── anim.mjs                lager rutene til animasjonsfilmen
├── film.sh                 rasteriserer rutene og setter sammen mp4-en
├── qa_alle.mjs             bygger alle 357 i alle tre palettene og teller avvik
├── test_plakat.mjs         bygger utvalgte plakater til fil
├── test_geo.py             røyktest av geometristegene før full kjøring
├── test_farger.py          fargeblindsimulering av palettene
├── test_app.py             kjører appen i Chromium og kontrollerer PDF-en
├── test_pdf_mot_svg.py     sammenligner PDF og SVG piksel for piksel
└── input/                  kildefiler (se LES_MEG.txt)
```

## Publisering og lokal kjøring

GitHub: *Settings → Pages → Deploy from a branch → `main` / `/docs`*.

Lokalt (ES-moduler og `fetch` krever HTTP):

```
python -m http.server 8000 -d docs
```

## Bygge dataene på nytt

```
pip install geopandas pyogrio shapely numpy pandas pyproj
bash build/00_hent.sh            # SSB-tabeller, Klass og kystklippede grenser
# legg rutenettet og de to Basisdata-zipene i build/input/ (se LES_MEG.txt)
python build/01_geo.py
python build/02_pakker.py
python build/03_font.py          # krever Open Sans installert lokalt
node build/qa_alle.mjs           # kontroll: alle 357 i alle tre palettene
python build/test_farger.py      # kontroll: fargeblindsimulering
python build/test_app.py         # kontroll: appen og PDF-en i Chromium
```

Ny årgang krever bare at `00_hent.sh` kjøres på nytt med oppdaterte årstall, og at
et nytt rutenett legges i `build/input/`.

## Metode

**Tetthetsflaten.** SSBs 250-metersruter legges ut på et finere raster (standard
100 m), glattes med en gaussisk kjerne på 320 m og regnes om til bosatte per km².
Konturene trekkes med marching squares og klippes mot kommuneomrisset. Glattingen
bevarer summen av bosatte eksakt, og det finere rasteret er en tegnemåte, ikke en
finere oppløsning: det legger ikke til informasjon dataene ikke har.

Rutene hentes med tre kilometers buffer rundt kommunen, slik at tettheten nær
grensa regnes av faktiske naboer og ikke av et tomrom. Bare flaten innenfor
kommunen tegnes.

**Seks klasser, ikke fem.** SSB-diagramstandarden setter fem klasser som normalen
for kart. Her brukes seks, fordi avstanden fra den tynnest befolkede kommunen
(Masfjorden, 74 bosatte per km² på det meste) til Oslo (19 100) er over 250 ganger.
Med fem klasser mettet Oslo på øverste bånd og mistet den tette kjernen, mens
spredtbygde kommuner fikk bare ett bånd. Klassegrensene er faste
(15, 60, 250, 1000, 4000, 12 000 bosatte per km²), så plakater kan sammenlignes.

**ColorBrewer i stedet for SSBs diagrampalett.** Tre valgbare skalaer: Greens,
Blues og YlOrRd, seks klasser. Dette er et bevisst avvik fra designsystemet.
Plakaten er først og fremst et kart, og ColorBrewers sekvensielle skalaer er bygd
og testet for klasseinndelte kartflater — jevne trinn i lyshet, kontrollert mot
fargeblindhet. `build/test_farger.py` validerer alle tre med simulering av
protanopi, deuteranopi og tritanopi, og måler i CAM02-UCS at lysheten faller jevnt,
at trinn med ett trinn imellom er tydelig ulike, at de to kategoriene i pyramiden
kan skilles, og at sjøen skiller seg både fra lyseste kartklasse og fra det hvite
landet. Det siste er det som binder: sjøen kan ikke gjøres særlig lysere enn
`#cfdffa` uten at kysten slutter å lese seg. Kjønnene er kategorier
og får hver sin kulør, ikke to trinn på samme skala. Hvor navn skifter fra mørk til
hvit tekst regnes av fargens luminans, ikke av et fast klassenummer: trinn fire i
grønnskalaen bærer hvit tekst, trinn fire i den rød-gule gjør det ikke.

**Sjøen** er Kartverkets kommuneflater, som går ut til territorialgrensen, minus
det kystklippede landet. Et rektangel malt blått under alt som ikke er norsk
kommune ville gjort Sverige, Finland og Russland om til havområder.

**Fast oppsett, valgt av kartet.** Grafene har sin egen flate og legger seg aldri
oppå kartet. To oppsett finnes: et bånd nederst — linjegraf, pyramide, stolper, i
den rekkefølgen — eller en kolonne til høyre. Begge prøves, og det som gir størst
målestokk vinner. I praksis får 339 kommuner båndet nederst og 18 kolonnen; de
atten har alle et forholdstall mellom høyde og bredde over 2,0, altså de virkelig
avlange — Asker, Larvik, Andøy, Marker. Rekkefølgen på grafene er den samme
overalt, så to plakater kan leses mot hverandre.

To tidligere utgaver prøvde å finne ledig plass i stedet: først et fritt søk over
arket, så en stabling i hjørnene. Begge fant plasser, men ulike for hver kommune,
og tegnforklaringen havnet stadig oppå kartet.

Tittelen ligger derimot oppå kartet, øverst til venstre. Den er ren tekst og
trenger ingen flate — men ligger den over et tett befolket bånd, legges det en hvit
bunn under, avgjort av belegningsgitteret. Tegnforklaringen står rett under
tittelen, og bredden regnes av antall klasser: Larvik har fire bånd, Oslo seks.

**Naboer.** Naboskapet regnes fra Kartverkets uklippede kommuneflater. Ellers hadde
Oslo mistet Nesodden. Omrisset som tegnes, er derimot kystklippet. Nabokommuner i
et annet fylke merkes med fylkesnavn og stiplet strek, ikke med farge alene.

**Grensene mellom naboene** er de faktiske fellesgrensene mellom to av kommunens
naboer, klippet til en ring like utenfor kommunen og skalert slik at strekene blir
like lange på papiret uansett kommunestørrelse. De deler omlandet i én sektor per
nabo, så hvert nabonavn hører til et sted. 93 prosent av nabonavnene får plass;
resten faller bort der grafene og andre navn tar plassen.

**Bydel der den finnes, ellers delområde.** Oslo, Bergen, Stavanger og
Trondheim har bydeler, og det er dem folk bruker. De 353 andre kommunene får
delområder: grunnkretser slått sammen på de seks første sifrene i
grunnkretsnummeret, med navn fra Klass 1.

Bydel kan ikke utledes av grunnkretsnummeret. Koden `030101` er delområdet
«Sentrum 1» i Klass 1 og bydelen «Gamle Oslo» i Klass 103 — samme seks sifre,
to ulike inndelinger. Koblingen hentes fra SSBs korrespondansetabell 2815,
*Bydelsinndeling 2020 – Delområde- og grunnkretsinndeling 2026*, som er samme
grunnkretsversjon som brukes ellers. Alle 1 669 grunnkretsene i de fire byene
er dekket, uten hull, og summen av bosatte per bydel er eksakt lik kommunens
egen rutesum.

Grunnen til at det ble gjort om: delområdene i de fire byene er analyseenheter
navngitt etter ett sted inne i seg, men de dekker langt mer. Delområdet
«Fossum» i Oslo har 34 000 bosatte over 8,3 km²; det Fossum folk mener, er et
hjørne av det. Og tre av Oslos største delområder — Bjerke, Grorud, Østensjø —
deler navn med en bydel uten å ha samme grenser. Den forvekslingen er den
farligste, for den ser riktig ut. Nå står det Grünerløkka, Gamle Oslo og
Frogner i stedet, med tall som kjennes igjen.

Områdene rangeres på folketall, ikke areal: i en by er alle områder små mot
kommunens areal, men det er folketallet som bærer en plakat. Høyst 15 navn per
plakat — det treffer bare Oslo, som har 17 bydeler.

## Animasjonsfilmen

`build/kommuneplakat-film.mp4` er en 31 sekunders film i samme format som
plakaten, 1080 × 1512, til sosiale medier. Plakaten bygges opp lag for lag,
morfes til to andre kommuner og ender med en payoff.

```
node build/anim.mjs      # skriver rutene som SVG til /tmp/kpfilm
bash build/film.sh       # rasteriserer og koder, én mp4 per scene
```

Filmen tegner ingenting selv. `poster.js` leverer plakaten oppdelt i navngitte
lag — `sjo`, `band0`–`band5`, `omriss`, `nabonavn`, `graf-pyramide` og så
videre — og filmen tenner og slukker dem. Det betyr at filmen ikke kan komme i
utakt med plakaten: rettes en farge eller en etikett, følger filmen etter. Lag-
markørene er SVG-kommentarer og endrer ingenting i den vanlige plakaten.

**Grensa morfes på ekte.** Kommunens største ring hentes ut, projiseres til
arkets millimeter, og resamples til 220 jevnt fordelte punkter. De to ringene
pares så opp: motsatt omløpsretning snus, og startpunktet roteres til det som
gir minst samlet avstand. Uten den oppretting vrir formen seg om seg selv i
stedet for å gli. Deretter interpoleres punkt for punkt.

Bare hovedringen morfes. Øyer og holmer kan ikke pares opp meningsfullt — Oslo
har 12 ringer i omrisset, Karmøy over hundre — så de tones med fyllet, mens
hovedformen glir. Flatene klippes til den morfende formen, ellers stikker Oslos
tette bånd utenfor grensa så snart formen trekker seg bort, og det leses som at
fyllet renner ut av kommunen. Formen fylles med landfarge først, så den ikke
står tom innvendig midtveis.

**Tetthetsflatene krysstones derimot.** To kommuner har ulikt rutenett, og å
interpolere mellom dem ville vært å dikte befolkning som ikke finnes.

**Grafene interpoleres i tallene.** Pyramiden endrer form fordi
alderssammensetningen faktisk endrer seg, og folketallet teller seg fra den ene
kommunen til den andre. Mellomverdiene er ikke statistikk, men de står på
skjermen i under et sekund og leses som bevegelse, ikke som tall.

Etikettene går ut før overgangen og inn etter den. Et første forsøk krysstonet
alt samtidig, og da lå to sett nabonavn, to tegnforklaringer og to
områdegrafer oppå hverandre i et helt sekund. Stolpegrafen bytter raskere enn
resten: den ligger i båndet nederst, langt fra kartet, og trenger ikke vente.

Kommunene velges øverst i `anim.mjs`. Nå er det Oslo, Karmøy og Alta: tett by,
øykommune, vidstrakt nord. Folketallet faller fra 728 714 til 22 074 mens
arealet går fra 454 til 3 855 km².

## Forbehold

- **Rutenettet er 250 m, ikke 100 m.** SSB publiserer ikke finere enn 250 m, og
  bare totalbefolkning på det nivået. Det organiske uttrykket kommer av glattingen.
- **Kartet viser 2025-tall på 2024-grenser.** Summen av ruter i en kommune ligger
  omtrent 2 prosent under folketallet for 2026, mest fordi årgangene er ulike.
- **105 kommuner har bare ett delområde** og får derfor ingen områdenavn.
- **Folketallsserien har hull og brudd.** SSBs aggregering bakdaterer ikke en
  kommune som er satt sammen av DELER av en oppdelt kommune — en sum krever hele
  kommuner. 17 kommuner får derfor ingen tall før sammenslåingen: Narvik og
  Hamarøy fra 2020 (Tysfjord ble delt), Heim, Hitra og Orkland fra 2020
  (Snillfjord ble delt i tre), og tilsvarende ved reformene i 1962, 1964, 1976 og
  1977. SSB leverer disse som `0`. Null er her et hull, ikke en verdi, og leses
  som et hull — ellers tegner plakaten en kurve langs bunnen i sytti år. Grafen
  sier fra når serien er avkortet.
- **Brudd merkes bare når Klass bekrefter dem.** 23 kommuner har et hopp i serien
  som SSBs Klass 131 bekrefter som grenseendring; de får stiplet linje og
  årstall. Ti andre hopp lar seg ikke bekrefte og merkes ikke: grensejusteringer
  som ikke endrer kommunenummeret står ikke i `codeChanges`, og noen hopp er
  ekte tall — Etnedal vokste 27 prosent i 2026 uten at noen grense ble flyttet.
- **Generalisering.** Flater og hull som blir mindre enn rundt én millimeter på
  papiret tas ikke med, og kystlinjen forenkles til under en halv millimeter.
  Terskelen følger plakatens målestokk, så den er den samme visuelt for alle
  kommuner. Det gjelder bare tegningen: alle folketall regnes mot den fulle
  geometrien.
- **Skriften i SVG-en.** SVG-en viser til Open Sans ved navn. PDF-en har skriften
  bygd inn, så den er det som bør sendes til trykkeriet.
- **Noen delområdenavn er arvegods.** Alta har delområder som heter «Tidligere
  Talvik Kommune Øst». Det er det offisielle navnet i Klass 1, og plakaten
  gjengir det som det står heller enn å finne på noe penere. De fire største
  byene slipper unna dette fordi de bruker bydel.
- Layouten er sett over for et utvalg kommuner, ikke alle 357, men `qa_alle.mjs`
  teller grafer og navn som ikke fikk plass, for alle 357 i alle tre palettene.

## Kilder

| Data | Kilde | Lisens |
|---|---|---|
| Bosatte på rutenett 250 m, 1.1.2025 | SSB, kart.ssb.no | NLOD |
| Alder og kjønn 2026 | SSB, tabell 07459 (25.02.2026) | CC BY 4.0 |
| Folketall 1951–2026 | SSB, tabell 06913, sammenslåtte tidsserier for kommuneinndelingen 2024 (15.04.2026) | CC BY 4.0 |
| Grunnkretser og delområder | SSB, Klass 1; Geonorge | CC BY 4.0 |
| Bydeler (Oslo, Bergen, Stavanger, Trondheim) | SSB, Klass 103 via korrespondanse 2815 | CC BY 4.0 |
| Kommunegrenser | Kartverket via Geonorge og robhop/fylker-og-kommuner | CC BY 4.0 |
| Kommunehistorikk (seriebrudd) | SSB, Klass 131 | CC BY 4.0 |
| Fargeskalaer | ColorBrewer, Cynthia Brewer og Mark Harrower, Pennsylvania State University | Apache 2.0 |
| SSBs logo | statisticsnorway/ssb-component-library, uendret | SSBs merke |
| Open Sans | Steve Matteson | SIL OFL 1.1 (`docs/fonts/OFL.txt`) |
| d3-contour, d3-array | Mike Bostock | ISC |
| jsPDF | James Hall, yWorks | MIT |
| svg2pdf.js | yWorks | MIT |
