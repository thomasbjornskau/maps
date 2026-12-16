#!/usr/bin/env bash
# Henter det som kan hentes automatisk. Kommunegrenser og befolkningsrutenett
# deles med kommuneplakaten og hentes ikke på nytt her.
set -euo pipefail
cd "$(dirname "$0")/input"
A="https://data.ssb.no/api/pxwebapi/v2/tables"

echo "Pendlingsstrømmer til de åtte regionsentrene (SSB tabell 03321) …"
curl -fsS -o pendling.csv "$A/03321/data?lang=no&outputFormat=csv\
&valueCodes%5BTid%5D=2025\
&valueCodes%5BArbstedKomm%5D=0301,4601,5001,1103,4204,5501,1508,1804,3403,4003\
&valueCodes%5BBokommuen%5D=*\
&valueCodes%5BContentsCode%5D=Sysselsatte"

echo "Sysselsatte etter bostedskommune, til nevneren …"
curl -fsS -o sysselsatte.csv "$A/03321/data?lang=no&outputFormat=csv\
&valueCodes%5BTid%5D=2025&valueCodes%5BBokommuen%5D=*&valueCodes%5BContentsCode%5D=Sysselsatte"

echo "ferdig. Kjør så 01_avstand.py, 02_regioner.py og 03_pakker.py."
