"""Steg 2: førsteutkast til hvilke kommuner som hører til hver storbyregion.

Avgrensningen bygger på pendling, fra SSBs tabell 03321: andelen sysselsatte
bosatt i en kommune som har arbeidssted i regionsenteret. Det er den samme
tanken som ligger bak et bo- og arbeidsmarked, og det er SSBs egne tall.

Tre krav må være oppfylt:

  1. Pendlerandelen er over terskelen.
  2. Kommunen ligger nær nok, målt som korteste vei over land fra steg 1.
     Uten dette kommer Nord-Fron med i Osloregionen på 6 prosent og 209 km —
     det er ukependling, ikke en forstad.
  3. Kommunen henger sammen med senteret gjennom andre kommuner som også er
     med. En region med hull i er ikke en region.

Resultatet er et UTKAST. Det skrives til build/regioner.json med listene i
klartekst, slik at de kan rettes for hånd. SSBs egen Oslo-plakat følger
jernbanen utover og er tegnet redaksjonelt; ingen regel som kan regnes ut
gjenskaper den helt. Modellen kommer til 40 av 42, men tar samtidig med
Kongsvinger-korridoren og Mjøsbyen, som plakaten holder utenfor.

Kjøres steget på nytt, beholdes alle håndrettinger som ligger i filen fra før.
"""
import csv
import json
import pickle
from collections import deque
from pathlib import Path

HER = Path(__file__).resolve().parent
KP = HER.parent.parent / "kommuneplakat"
RAW = HER / "input"
UT = HER / "work"
FIL = HER / "regioner.json"

TERSKEL = 5.0          # prosent av de sysselsatte som jobber i senteret
MAKS_KM = 150.0        # korteste vei over land fra senteret

REGIONER = [
    ("0301", "Oslo", "Oslo og omegn"),
    ("4601", "Bergen", "Bergen og omegn"),
    ("5001", "Trondheim", "Trondheim og omegn"),
    ("1103", "Stavanger", "Stavanger og omegn"),
    ("4204", "Kristiansand", "Kristiansand og omegn"),
    ("5501", "Tromsø", "Tromsø og omegn"),
    ("1508", "Ålesund", "Ålesund og omegn"),
    ("1804", "Bodø", "Bodø og omegn"),
]


def les_tall(path, ncol):
    ut = {}
    with open(path, encoding="utf-8-sig") as fh:
        rd = csv.reader(fh)
        next(rd)
        for r in rd:
            v = r[ncol].strip()
            ut[tuple(r[:ncol])] = int(v) if v and v not in ("..", ".", ":", "-") else 0
    return ut


def sammenhengende(koder, naboer, start):
    """Beholder bare den delen av utvalget som henger sammen med senteret."""
    inne, sett, kø = set(koder), {start}, deque([start])
    while kø:
        k = kø.popleft()
        for n in naboer.get(k, []):
            m = n["knr"] if isinstance(n, dict) else n
            if m in inne and m not in sett:
                sett.add(m)
                kø.append(m)
    return sett


def main():
    geo = pickle.load(open(KP / "build" / "work" / "geo.pkl", "rb"))
    avst = pickle.load(open(UT / "avstand.pkl", "rb"))["avstand"]
    naboer = geo["naboer"]
    navn = {k["knr"]: k["navn"] for k in
            json.load(open(KP / "docs" / "data" / "kommuner.json"))["kommuner"]}

    pend = les_tall(RAW / "pendling.csv", 2)
    tot = les_tall(RAW / "sysselsatte.csv", 1)

    gammel = json.load(open(FIL, encoding="utf-8")) if FIL.exists() else {}
    gamle = {r["senter"]: r for r in gammel.get("regioner", [])}

    ut = []
    for senter, sentrum, tittel in REGIONER:
        g = gamle.get(senter, {})
        terskel = g.get("terskel", TERSKEL)
        maks = g.get("maksKm", MAKS_KM)

        kandidater = {senter}
        for k in avst[senter]:
            if k == senter or not tot.get((k,)):
                continue
            andel = 100 * pend.get((senter, k), 0) / tot[(k,)]
            if andel >= terskel and avst[senter][k] <= maks:
                kandidater.add(k)
        valgt = sammenhengende(kandidater, naboer, senter)

        # Håndrettinger fra forrige kjøring overlever
        lagtTil = [k for k in g.get("lagtTil", []) if k in navn]
        fjernet = [k for k in g.get("fjernet", []) if k in navn]
        endelig = sorted((valgt | set(lagtTil)) - set(fjernet) | {senter})

        ut.append({
            "senter": senter,
            "senternavn": sentrum,
            "tittel": g.get("tittel", tittel),
            "terskel": terskel,
            "maksKm": maks,
            "_merknad": "kommuner = resultatet. Rett ved å føre koder inn i "
                        "lagtTil eller fjernet; de overlever ny kjøring.",
            "lagtTil": lagtTil,
            "fjernet": fjernet,
            "tidsmerker": g.get("tidsmerker", []),
            "kommuner": endelig,
            "kommunenavn": {k: navn.get(k, k) for k in endelig},
        })
        print(f"  {sentrum:14} {len(endelig):3d} kommuner "
              f"(terskel {terskel} %, maks {maks:.0f} km"
              f"{', ' + str(len(lagtTil)) + ' lagt til' if lagtTil else ''}"
              f"{', ' + str(len(fjernet)) + ' fjernet' if fjernet else ''})")

    FIL.write_text(json.dumps({
        "_om": "Førsteutkast fra pendling (SSB tabell 03321). Listene kan rettes "
               "for hånd: før koder inn i lagtTil eller fjernet, så overlever de "
               "en ny kjøring av 02_regioner.py.",
        "_tidsmerker": "Reisetid i kanten av plakaten. Format: "
                       "{\"til\": \"Gran\", \"tid\": \"1t 05\", \"mate\": \"tog\"}. "
                       "Tom til vi har en kilde — tider skal ikke gjettes.",
        "kilde": "SSB tabell 03321, pendlingsstrømmer 2025",
        "regioner": ut,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"skrev {FIL.relative_to(HER.parent)}")


if __name__ == "__main__":
    main()
