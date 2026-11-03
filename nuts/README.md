# Hva er NUTS?

Pedagogisk forklaring av NUTS (Klass 508) for et bredt publikum, med NUTS 2027 som eget kapittel.

## Innhold

1. Et felles regionkart for Europa (Europakart NUTS 2024, Norden-sammenligning, Eurostats terskler)
2. Trappen: NUTS 1 → NUTS 2 → NUTS 3 → LAU (interaktivt Norgeskart)
3. Slik leser du en NUTS-kode (kodens anatomi, 2026 mot 2027)
4. Det NUTS ikke er (landsdeler, fylker, kommuner)
5. NUTS 2027: sju regioner blir fem (før/etter-kart, folkemengde mot terskel, kodetabell)
6. Svalbard og Jan Mayen
7. Finn kommunen din (hele kodekjeden før og etter)

## Data

- **Koder:** hentes live fra Klass-API-et ved hver lasting (versjon 3319 = NUTS 2026, 3649 = NUTS 2027). Lagret uttrekk fra 3. november 2026 ligger innebygd i `index.html` som reserve, og i `data/snapshot.json`.
- **Endringstabell:** siden spør Klass (`/classifications/508/changes`) og viser automatisk at den er publisert når SSB legger den ut. Inntil da er kodetabellen utledet av hierarkiet.
- **Folkemengde:** SSB, tabell 07459, 1.1.2026 (sist oppdatert 25.02.2026). Hardkodet.
- **Kart:** Eurostat/GISCO via Nuts2json, NUTS 2024, EPSG:3035. © EuroGeographics. Forenklet og innebygd.

## Publisering

Én selvstendig fil, ingen byggesteg. Legg mappen `nuts/` i et repo med GitHub Pages slått på.

## Ved neste NUTS-versjon

Legg inn ny versjons-ID fra Klass i skriptet nederst i `index.html` (søk etter `3649`). Kartgeometrien må bare byttes hvis fylkesgrensene endres.
