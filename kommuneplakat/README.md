# Kommuneplakat

Velg en kommune og last ned en plakat i 50 × 70 cm som SVG. Plakaten viser hvor folk
bor, tegnet fra SSBs befolkningsrutenett som myke tetthetsbånd, med kommuneomriss,
delområder, nabokommuner, befolkningspyramide og folketall tilbake til 1951.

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
│   ├── charts.js           pyramide, folketall, delområder, tegnforklaring
│   └── vendor/             d3-contour og d3-array (marching squares)
└── data/
    ├── kommuner.json       lista til nedtrekksmenyen
    └── kommune/<knr>.json  én pakke per kommune, 357 stykker

build/                      ← byggeskript, publiseres ikke
├── 00_hent.sh              henter det som kan hentes automatisk
├── 01_geo.py               omriss, naboskap, delområder
├── 02_pakker.py            én datapakke per kommune
├── qa_alle.mjs             bygger alle 357 plakater og melder feil
├── test_plakat.mjs         bygger utvalgte plakater til fil
├── test_app.py             laster nettstedet i Chromium og tar skjermbilde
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
node build/qa_alle.mjs           # kontroll: bygger alle 357 plakater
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
Fargene er SSBs sekvensielle grønnskala, 7 trinn, de seks første.

**Adaptiv plassering.** Kommuneformene spenner fra kompakte Oslo til Larvik på
27 × 60 km. Kartet tegnes først, rasteriseres til et belegningsgitter der folk
teller mer enn tomt land, og hver graf settes der den dekker minst. Tittelen står
alltid øverst til høyre; bredden måles av navnet, slik at «Unjárga - Nesseby»
ikke legger seg over tegnforklaringen.

**Naboer.** Naboskapet regnes fra Kartverkets uklippede kommuneflater, som går ut
til territorialgrensen. Ellers hadde Oslo mistet Nesodden. Omrisset som tegnes, er
derimot kystklippet. Nabokommuner i et annet fylke merkes med fylkesnavn og
stiplet strek, ikke med farge alene.

**Delområder** er grunnkretser slått sammen på de seks første sifrene i
grunnkretsnummeret, med navn fra Klass 1. De rangeres på folketall, ikke areal:
i en by er alle delområder små mot kommunens areal, men det er folketallet som
bærer en plakat. Høyst 15 navn per plakat.

## Forbehold

- **Rutenettet er 250 m, ikke 100 m.** SSB publiserer ikke finere enn 250 m, og
  bare totalbefolkning på det nivået. Det organiske uttrykket kommer av glattingen.
- **Kartet viser 2025-tall på 2024-grenser.** Summen av ruter i en kommune ligger
  omtrent 2 prosent under folketallet for 2026, mest fordi årgangene er ulike.
- **Bydeler er ikke med.** Oslo, Bergen, Stavanger og Trondheim har en egen
  bydelsinndeling (Klass 103) som ikke kan utledes av grunnkretsnummeret — kodene
  kolliderer med delområdekodene uten å bety det samme. Plakaten bruker delområder.
- **105 kommuner har bare ett delområde** og får derfor ingen delområdenavn.
- **Skriften.** SVG-en viser til Open Sans ved navn. Skal plakaten trykkes, må
  skriften følge med eller gjøres om til kurver.
- Layouten er sett over for et utvalg kommuner, ikke alle 357.

## Kilder

| Data | Kilde | Lisens |
|---|---|---|
| Bosatte på rutenett 250 m, 1.1.2025 | SSB, kart.ssb.no | NLOD |
| Alder og kjønn 2026 | SSB, tabell 07459 (25.02.2026) | CC BY 4.0 |
| Folketall 1951–2026 | SSB, tabell 06913, sammenslåtte tidsserier for kommuneinndelingen 2024 (15.04.2026) | CC BY 4.0 |
| Grunnkretser og delområder | SSB, Klass 1; Geonorge | CC BY 4.0 |
| Kommunegrenser | Kartverket via Geonorge og robhop/fylker-og-kommuner | CC BY 4.0 |
| d3-contour, d3-array | Mike Bostock | ISC |
