"""
Steg 1: kommuneomriss, naboer og delområder, i EPSG:25833.

Omrisset er kystklippet (robhop/fylker-og-kommuner, CC BY 4.0 på Kartverkets data).
Naboskap regnes derimot fra Kartverkets uklippede kommuneflater, som går ut til
territorialgrensen — ellers mistes naboer som bare møtes over en fjord.
"""
import json, pickle, sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import shapely
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "build" / "input"
OUT = ROOT / "build" / "work"
OUT.mkdir(parents=True, exist_ok=True)
UTM = 25833

FYLKESNAVN = {
    "03": "Oslo", "11": "Rogaland", "15": "Møre og Romsdal", "18": "Nordland",
    "31": "Østfold", "32": "Akershus", "33": "Buskerud", "34": "Innlandet",
    "39": "Vestfold", "40": "Telemark", "42": "Agder", "46": "Vestland",
    "50": "Trøndelag", "55": "Troms", "56": "Finnmark",
}


def land_outlines():
    g = gpd.read_file(RAW / "kom_L.geojson", engine="pyogrio")
    g["knr"] = g.kommunenummer.astype(str).str.zfill(4)
    g = g.set_crs(4326, allow_override=True).to_crs(UTM)
    return {r.knr: shapely.make_valid(r.geometry) for r in g.itertuples()}


def sea_outlines():
    """Kartverkets kommuneflater, ut til territorialgrensen — kun til naboskap."""
    p = next(RAW.glob("**/Basisdata_*Kommuner_GeoJSON.geojson"), None)
    if p is None:
        raise SystemExit(f"Fant ingen Kartverket-kommunefil i {RAW}")
    d = json.load(open(p, encoding="utf-8-sig"))
    out = {}
    for f in d["features"]:
        pr = f["properties"]
        if pr.get("objtype") != "Kommune":
            continue
        knr = str(pr["kommunenummer"]).zfill(4)
        out[knr] = shapely.make_valid(shapely.geometry.shape(f["geometry"]))
    return out


def neighbours(sea, land):
    """Naboer per kommune, med et punkt utenfor grensa der navnet kan stå."""
    codes = list(sea)
    tree = shapely.STRtree([sea[c] for c in codes])
    res = {}
    for knr, geo in sea.items():
        own_land = land.get(knr)
        anchor = (own_land or geo).representative_point()
        found = []
        for i in tree.query(geo):
            nb = codes[i]
            if nb == knr:
                continue
            shared = geo.intersection(sea[nb])
            # Et felles punkt er ikke et naboskap; krev en reell felles grense
            length = shared.length if not shared.is_empty else 0
            if length < 500:
                continue
            # Midtpunkt på den lengste sammenhengende delen av fellesgrensa
            parts = [p for p in shapely.get_parts(shared) if p.geom_type in ("LineString", "MultiLineString")]
            line = max(parts, key=lambda p: p.length) if parts else shared
            try:
                mid = line.interpolate(0.5, normalized=True)
            except Exception:
                mid = shared.centroid
            # Skyv punktet utover, bort fra egen kommune
            dx, dy = mid.x - anchor.x, mid.y - anchor.y
            n = np.hypot(dx, dy) or 1.0
            found.append({
                "knr": nb,
                "lengde": round(length),
                "x": round(mid.x, 1), "y": round(mid.y, 1),
                "ux": round(dx / n, 4), "uy": round(dy / n, 4),
            })
        found.sort(key=lambda d: -d["lengde"])
        res[knr] = found
    return res


def delomrader(land):
    """Delområder: grunnkretser slått sammen på de seks første sifrene,
    klippet mot det kystklippede kommuneomrisset."""
    p = next(RAW.glob("**/Basisdata_*Grunnkrets_GeoJSON.geojson"), None)
    if p is None:
        raise SystemExit(f"Fant ingen grunnkretsfil i {RAW}")
    g = gpd.read_file(p, engine="pyogrio", columns=["grunnkretsnummer", "kommunenummer"])
    g["gk"] = g.grunnkretsnummer.astype(str).str.zfill(8)
    g["do"] = g.gk.str[:6]
    g["knr"] = g.gk.str[:4]
    out = {}
    for knr, part in g.groupby("knr"):
        if knr not in land:
            continue
        clip = land[knr]
        areas = {}
        for do, sub in part.groupby("do"):
            geo = shapely.make_valid(unary_union(list(sub.geometry)))
            geo = shapely.make_valid(geo.intersection(clip))
            if geo.is_empty or geo.area < 1000:
                continue
            areas[do] = geo
        if len(areas) > 1:
            out[knr] = areas
    return out


def main():
    print("1/4 kystklippede omriss …", flush=True)
    land = land_outlines()
    print(f"    {len(land)} kommuner")

    print("2/4 Kartverkets flater (til naboskap) …", flush=True)
    sea = sea_outlines()
    missing = set(land) ^ set(sea)
    if missing:
        print(f"    ADVARSEL: {len(missing)} kommuner finnes bare i én kilde: {sorted(missing)[:8]}")

    print("3/4 naboer …", flush=True)
    nb = neighbours(sea, land)
    counts = [len(v) for v in nb.values()]
    print(f"    median {int(np.median(counts))} naboer, maks {max(counts)}, uten naboer: {sum(1 for c in counts if c == 0)}")

    print("4/4 delområder …", flush=True)
    do = delomrader(land)
    print(f"    {len(do)} kommuner har mer enn ett delområde; "
          f"{sum(len(v) for v in do.values())} delområder i alt")

    with open(OUT / "geo.pkl", "wb") as fh:
        pickle.dump({"land": land, "naboer": nb, "delomrader": do, "fylkesnavn": FYLKESNAVN}, fh)
    print("skrev work/geo.pkl")


if __name__ == "__main__":
    main()
