"""Steg 1: avstand og omtrentlig kjøretid mellom kommunesentra.

Ingen rutetjeneste er tilgjengelig i dette miljøet, så kjøretiden modelleres.
Modellen er ikke luftlinje: den regner korteste vei over LAND på et rutenett,
slik at en fjord må rundes i stedet for å krysses. Det er forskjellen på å
påstå at Nesodden ligger ti minutter fra Oslo og å se at veien går om Vinterbro.

Vann er likevel farbart, til en kostnad. Uten det ville Askøy, Sotra og Tromsø
vært uendelig langt unna, siden de ligger på øyer med bro. En uniform straff
gjør en kort brostrekning billig og en lang fjordkryssing dyr, som i
virkeligheten.

Hva som er validert, og hva som ikke er det:

  * Omregningen fra kilometer til minutter er tilpasset de sju kjøretidene
    som står på SSBs egen Oslo-plakat, og treffer dem (se test_kalibrering.py).
  * Vannstraffen er IKKE validert. Oslo-plakaten har ingen kryssing av
    betydning, så det finnes ingen målepunkter å kalibrere den mot. Den er et
    valg, og den betyr mest for Bergen, Ålesund, Tromsø, Bodø og Stavanger.

Derfor skrives resultatet til build/regioner.json som en redigerbar liste.
Modellen gir et førsteutkast; mennesket har siste ord.
"""
import csv
import json
import pickle
import sys
from pathlib import Path

import numpy as np
import shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

HER = Path(__file__).resolve().parent
KP = HER.parent.parent / "kommuneplakat" / "build"      # deler kildedata med kommuneplakaten
UT = HER / "work"

CELLE = 2000.0          # meter per rute i avstandsgitteret
VANN_STRAFF = 4.0       # vann koster fire ganger land per meter
GRID = 250              # SSBs rutestørrelse, til befolkningstyngdepunktene

# Regionsentrene. Koden er kommunen; punktet regnes som befolkningens
# tyngdepunkt i den kommunen, ikke som geometrisk sentrum — Ringerike er et
# stort skogsareal med Hønefoss i ett hjørne.
SENTRE = {
    "0301": "Oslo",
    "4601": "Bergen",
    "5001": "Trondheim",
    "1103": "Stavanger",
    "4204": "Kristiansand",
    "5501": "Tromsø",
    "1508": "Ålesund",
    "1804": "Bodø",
    "3403": "Hamar",
    "4003": "Skien",
}

# Kjøretidene som står trykt på SSBs Oslo-plakat, i minutter. Dette er de
# eneste fasitpunktene som finnes, og hele omregningen hviler på dem.
# Stedsnavnet er kommunesenteret i kommunen som er oppgitt.
FASIT = [
    ("3446", "Gran", 65),
    ("3240", "Eidsvoll", 60),
    ("3305", "Hønefoss (Ringerike)", 80),
    ("3303", "Kongsberg", 80),
    ("3909", "Sandefjord", 95),
    ("3118", "Mysen (Indre Østfold)", 65),
    ("3107", "Sarpsborg", 75),
]


def befolkningstyngdepunkt(land):
    """Hvor folk faktisk bor i hver kommune, fra SSBs 250-metersrutenett.

    Et geometrisk sentrum ville lagt Ringerikes senter midt i Holleia og
    Oslos på Brekkesaga i Nordmarka. Reisetid måles fra der folk er.
    """
    fil = next(KP.glob("input/*befolkning_250m_*.csv"))
    xs, ys, bs = [], [], []
    with open(fil, encoding="utf-8-sig") as fh:
        rd = csv.reader(fh, delimiter=";")
        next(rd)
        for r in rd:
            rid = int(r[1])
            xs.append(rid // 10 ** 7 - 2_000_000 + GRID / 2)
            ys.append(rid % 10 ** 7 + GRID / 2)
            bs.append(int(r[2]))
    X, Y, B = np.array(xs), np.array(ys), np.array(bs)

    ut = {}
    tre = shapely.STRtree(shapely.points(X, Y))
    for knr, geo in land.items():
        idx = tre.query(geo, predicate="contains")
        if len(idx) == 0 or B[idx].sum() == 0:
            p = geo.representative_point()
            ut[knr] = (p.x, p.y, 0)
            continue
        w = B[idx]
        ut[knr] = (float((X[idx] * w).sum() / w.sum()),
                   float((Y[idx] * w).sum() / w.sum()), int(w.sum()))
    return ut


def landgitter(land):
    """Rasteriserer alt land til et rutenett, og bygger grafen over det."""
    alle = shapely.union_all(list(land.values()))
    minx, miny, maxx, maxy = alle.bounds
    minx, miny = np.floor(minx / CELLE) * CELLE - CELLE, np.floor(miny / CELLE) * CELLE - CELLE
    nx = int(np.ceil((maxx - minx) / CELLE)) + 2
    ny = int(np.ceil((maxy - miny) / CELLE)) + 2

    cx = minx + (np.arange(nx) + 0.5) * CELLE
    cy = miny + (np.arange(ny) + 0.5) * CELLE
    GX, GY = np.meshgrid(cx, cy)
    pkt = shapely.points(GX.ravel(), GY.ravel())
    tre = shapely.STRtree(pkt)
    erLand = np.zeros(nx * ny, dtype=bool)
    for geo in land.values():
        erLand[tre.query(geo, predicate="intersects")] = True
    erLand = erLand.reshape(ny, nx)
    return erLand, (minx, miny, nx, ny)


def bygg_graf(erLand):
    """8-nabo-graf. En kant koster lengden sin, ganger straff hvis den går i vann."""
    ny, nx = erLand.shape
    idx = np.arange(ny * nx).reshape(ny, nx)
    kost = np.where(erLand, 1.0, VANN_STRAFF)
    rader, kol, vekt = [], [], []
    for dy, dx in [(0, 1), (1, 0), (1, 1), (1, -1)]:
        a = idx[max(0, -dy):ny - max(0, dy), max(0, -dx):nx - max(0, dx)]
        b = idx[max(0, dy):ny - max(0, -dy), max(0, dx):nx - max(0, -dx)]
        lengde = CELLE * np.hypot(dy, dx)
        # Kanten koster snittet av de to rutenes kostnad
        ka = kost.ravel()[a.ravel()]
        kb = kost.ravel()[b.ravel()]
        w = lengde * (ka + kb) / 2
        rader += [a.ravel(), b.ravel()]
        kol += [b.ravel(), a.ravel()]
        vekt += [w, w]
    n = ny * nx
    return coo_matrix((np.concatenate(vekt),
                       (np.concatenate(rader), np.concatenate(kol))), shape=(n, n)).tocsr()


def main():
    UT.mkdir(parents=True, exist_ok=True)
    geo = pickle.load(open(KP / "work" / "geo.pkl", "rb"))
    land = geo["land"]
    print(f"1/4 {len(land)} kommuner")

    print("2/4 befolkningstyngdepunkt …", flush=True)
    sentrum = befolkningstyngdepunkt(land)

    print(f"3/4 landgitter på {CELLE/1000:.0f} km …", flush=True)
    erLand, (minx, miny, nx, ny) = landgitter(land)
    print(f"    {nx} x {ny} ruter, {erLand.sum()} er land ({100*erLand.mean():.0f} %)")
    G = bygg_graf(erLand)

    def rute(x, y):
        gx = int(np.clip((x - minx) / CELLE, 0, nx - 1))
        gy = int(np.clip((y - miny) / CELLE, 0, ny - 1))
        return gy * nx + gx

    print("4/4 korteste vei fra hvert regionsenter …", flush=True)
    kilder = [rute(*sentrum[k][:2]) for k in SENTRE]
    D = dijkstra(G, directed=False, indices=kilder)

    avstand = {}
    for i, knr in enumerate(SENTRE):
        avstand[knr] = {k: float(D[i, rute(*sentrum[k][:2])]) / 1000 for k in land}
        n_uendelig = sum(1 for v in avstand[knr].values() if not np.isfinite(v))
        print(f"    {SENTRE[knr]:14} {n_uendelig} kommuner uten forbindelse")

    with open(UT / "avstand.pkl", "wb") as fh:
        pickle.dump({"avstand": avstand, "sentrum": sentrum, "sentre": SENTRE,
                     "fasit": FASIT, "celle": CELLE, "vannstraff": VANN_STRAFF}, fh)
    print("skrev work/avstand.pkl")


if __name__ == "__main__":
    main()
