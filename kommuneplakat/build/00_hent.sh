#!/usr/bin/env bash
# Henter det som kan hentes automatisk, til build/input/.
# Rutenettet og de to Basisdata-filene må lastes ned manuelt — se LES_MEG.txt.
set -euo pipefail
cd "$(dirname "$0")/input"
A="https://data.ssb.no/api/pxwebapi/v2/tables"

echo "Folketall 1951– (SSB tabell 06913, sammenslåtte tidsserier) …"
curl -fsS -o folketall.csv "$A/06913/data?lang=no&outputFormat=csv\
&valueCodes%5BTid%5D=from%281951%29&valueCodes%5BContentsCode%5D=Folkemengde\
&valueCodes%5BRegion%5D=*&codelist%5BRegion%5D=agg_KommSummerHist"

echo "Alder og kjønn (SSB tabell 07459) …"
curl -fsS -o pyramide2026.csv "$A/07459/data?lang=no&outputFormat=csv\
&valueCodes%5BRegion%5D=*&valueCodes%5BKjonn%5D=*&valueCodes%5BAlder%5D=*\
&valueCodes%5BTid%5D=2026&valueCodes%5BContentsCode%5D=Personer1"

echo "Grunnkrets- og delområdenavn (SSB Klass 1) …"
curl -fsS -o klass_gk.json "https://data.ssb.no/api/klass/v1/classifications/1/codesAt.json?date=2026-01-01"

# Bydel kan IKKE utledes av grunnkretsnummeret: koden 030101 er delområdet
# «Sentrum 1» i Klass 1 og bydelen «Gamle Oslo» i Klass 103 — samme seks
# sifre, to ulike inndelinger. Korrespondansetabellen er veien.
echo "Bydel per grunnkrets (SSB Klass, korrespondanse 2815) …"
curl -fsS -o klass_bydel.json "https://data.ssb.no/api/klass/v1/correspondencetables/2815.json"

echo "Kystklippede kommunegrenser (Kartverket via robhop/fylker-og-kommuner) …"
curl -fsSL -o kom_L.geojson "https://raw.githubusercontent.com/robhop/fylker-og-kommuner/main/Kommuner-L.geojson"

echo "Ferdig. Pakk ut de to Basisdata-zipene i denne mappa, og kjør så byggeskriptene."
