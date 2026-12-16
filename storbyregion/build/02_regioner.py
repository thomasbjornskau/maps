"""Steg 2: førsteutkast til hvilke kommuner som hører til hver storbyregion.

Avgrensningen er kjøretid: kommuner innenfor 95 minutter med bil fra
regionsenteret, målt på veinettet (steg 4). Det er den samme tanken som ligger
bak SSBs egen «Oslo og omegn», der grensen er satt etter reisetid.

95 minutter er ikke valgt på slump. Det er nøyaktig 1t 35, den ytterste
togtiden som står trykt på referanseplakaten, og det er terskelen som
gjenskaper den best: 40 av 42 kommuner, mot 41 av 42 for pendling — men med
sju kommuner for mye i stedet for elleve.

Tre krav må være oppfylt:

  1. Kjøretiden er under terskelen.
  2. Minst 3 prosent av de sysselsatte arbeider i senteret. Tid alene holder
     ikke: Hamar ligger under 95 minutter fra hele Osloområdet og slukte 32
     kommuner. Pendlerkravet tar det ned til seks, og rører ikke Oslo.
  3. Kommunen henger sammen med senteret gjennom andre kommuner som også er
     med. En region med hull i er ikke en region.

Terskelen er hevet i Tromsø (160 min) og Bodø (140), der omlandet rett og
slett ligger lenger unna — Tromsø får to kommuner på 95 minutter. Terskelen
trykkes på plakaten, så hver plakat sier sin egen regel.

Resultatet er et UTKAST. Det skrives til build/regioner.json med listene i
klartekst, slik at de kan rettes for hånd. Referanseplakaten er tegnet
redaksjonelt langs jernbanen, og de to kommunene regelen bommer på — Sandefjord
og Færder — ligger 102 og 104 minutter unna med bil, men 1t 35 med tog.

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

TERSKEL_MIN = 95.0     # minutter med bil fra regionsenteret
TERSKEL_PEND = 3.0     # prosent av de sysselsatte som jobber i senteret

# Tid alene holder ikke. Hamar ligger under 95 minutter fra hele Osloområdet og
# slukte 32 kommuner; pendlerkravet tar det ned til seks. Og i nord ligger
# omlandet rett og slett lenger unna: Tromsø får to kommuner på 95 minutter.
# Terskelen er derfor hevet der regionen ellers ikke ville vært en region, og
# den trykkes på plakaten, så hver plakat sier sin egen regel.
OVERSTYR_MIN = {"5501": 160.0, "1804": 140.0}

REGIONER = [
    ("0301", "Oslo", "Oslo og omegn"),
    ("4601", "Bergen", "Bergen og omegn"),
    ("5001", "Trondheim", "Trondheim og omegn"),
    ("1103", "Stavanger", "Stavanger og omegn"),
    ("4204", "Kristiansand", "Kristiansand og omegn"),
    ("5501", "Tromsø", "Tromsø og omegn"),
    ("1508", "Ålesund", "Ålesund og omegn"),
    ("1804", "Bodø", "Bodø og omegn"),
    ("3403", "Hamar", "Hamar og omegn"),
    ("4003", "Skien", "Skien og omegn"),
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
    rt = HER / "work" / "reisetid.json"
    if not rt.exists():
        raise SystemExit("Mangler work/reisetid.json. Kjør build/04_reisetid.py først.")
    reisetid = json.load(open(rt, encoding="utf-8"))["tider"]

    gammel = json.load(open(FIL, encoding="utf-8")) if FIL.exists() else {}
    gamle = {r["senter"]: r for r in gammel.get("regioner", [])}

    ut = []
    for senter, sentrum, tittel in REGIONER:
        g = gamle.get(senter, {})
        terskel = g.get("terskelMin", OVERSTYR_MIN.get(senter, TERSKEL_MIN))
        terskelP = g.get("terskelPendling", TERSKEL_PEND)

        kandidater = {senter}
        for k, t in reisetid[senter].items():
            if k == senter or t is None or t > terskel:
                continue
            andel = 100 * pend.get((senter, k), 0) / tot[(k,)] if tot.get((k,)) else 0
            if andel >= terskelP:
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
            "terskelMin": terskel,
            "terskelPendling": terskelP,
            "_merknad": "kommuner = resultatet. Rett ved å føre koder inn i "
                        "lagtTil eller fjernet; de overlever ny kjøring.",
            "lagtTil": lagtTil,
            "fjernet": fjernet,
            "tidsmerker": g.get("tidsmerker", []),
            "kommuner": endelig,
            "kommunenavn": {k: navn.get(k, k) for k in endelig},
        })
        print(f"  {sentrum:14} {len(endelig):3d} kommuner "
              f"(under {terskel:.0f} min med bil og minst {terskelP:.0f} % pendlere"
              f"{', ' + str(len(lagtTil)) + ' lagt til' if lagtTil else ''}"
              f"{', ' + str(len(fjernet)) + ' fjernet' if fjernet else ''})")

    FIL.write_text(json.dumps({
        "_om": "Førsteutkast fra kjøretid på veinettet. Listene kan rettes "
               "for hånd: før koder inn i lagtTil eller fjernet, så overlever de "
               "en ny kjøring av 02_regioner.py.",
        "_tidsmerker": "Reisetid i kanten av plakaten. Format: "
                       "{\"til\": \"Gran\", \"tid\": \"1t 05\", \"mate\": \"tog\"}. "
                       "Tom til vi har en kilde — tider skal ikke gjettes.",
        "kilde": "Kjøretid: OSRM på OpenStreetMap-data. Pendling: SSB tabell 03321, 2025.",
        "regioner": ut,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"skrev {FIL.relative_to(HER.parent)}")


if __name__ == "__main__":
    main()
