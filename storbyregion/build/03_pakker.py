"""Steg 3: én datapakke per storbyregion til docs/data/.

Hver pakke har kommunegrensene, sjøen, folketallet, pendlerandelen og hvilken
sone hver kommune hører til. Sonene er det fargen på plakaten viser.

Hvorfor kjøretid og ikke folketall styrer fargen: SSBs egen «Oslo og omegn»
farger konsentrisk utover fra sentrum — Nittedal med 26 000 er oransje mens
Fredrikstad med 84 000 er blek gul. Fargen sier altså noe om avstand til
sentrum, ikke om størrelse. Størrelsen står i stedet som tall ved navnet.

Sonene er kjøretid: under 30 minutter, 30–60, 60–90 og over. Samme trinn på
alle ti plakatene, så de kan leses mot hverandre. Da henger plakaten sammen om
én målestokk — den samme som avgrenser regionen — og legenden kan si hvor mange
som bor i hvert belte.
"""
import csv
import json
import pickle
import sys
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer
from shapely.ops import unary_union

HER = Path(__file__).resolve().parent
sys.path.insert(0, str(HER))
from felles import utsnitt, dropp_sma, ARK_B, ARK_H

KP = HER.parent.parent / "kommuneplakat"
RAW = HER / "input"
UT = HER.parent / "docs" / "data"

# Sonegrenser i minutter med bil fra senteret. Sone 0 er senteret selv.
SONER = [30.0, 60.0, 90.0]
MIN_MM = 0.5            # minste øy som tegnes, målt på papiret
TOL_MM = 0.25           # forenkling, målt på papiret


def les_tall(path, ncol):
    ut = {}
    with open(path, encoding="utf-8-sig") as fh:
        rd = csv.reader(fh)
        next(rd)
        for r in rd:
            v = r[ncol].strip()
            ut[tuple(r[:ncol])] = int(v) if v and v not in ("..", ".", ":", "-") else 0
    return ut


def sea_outlines():
    """Kartverkets kommuneflater, som går ut til territorialgrensen."""
    import geopandas as gpd
    p = next(KP.glob("build/input/**/Basisdata_*Kommuner_GeoJSON.geojson"))
    g = gpd.read_file(p, engine="pyogrio", columns=["kommunenummer"])
    g["knr"] = g.kommunenummer.astype(str).str.zfill(4)
    return {k: shapely.make_valid(unary_union(list(v.geometry)))
            for k, v in g.groupby("knr")}


def ringer(geo, x0, y0):
    ut = []
    if geo is None or geo.is_empty:
        return ut
    for poly in shapely.get_parts(geo) if geo.geom_type.startswith("Multi") else [geo]:
        if poly.geom_type != "Polygon" or poly.is_empty:
            continue
        for r in [poly.exterior, *poly.interiors]:
            c = np.asarray(r.coords)
            if len(c) >= 4:
                ut.append([[round(float(a - x0)), round(float(b - y0))] for a, b in c])
    return ut


def main():
    UT.mkdir(parents=True, exist_ok=True)
    geo = pickle.load(open(KP / "build" / "work" / "geo.pkl", "rb"))
    land, fylkesnavn = geo["land"], geo["fylkesnavn"]
    reg = json.load(open(HER / "regioner.json", encoding="utf-8"))
    idx = {k["knr"]: k for k in
           json.load(open(KP / "docs" / "data" / "kommuner.json"))["kommuner"]}
    pend = les_tall(RAW / "pendling.csv", 2)
    syss = les_tall(RAW / "sysselsatte.csv", 1)
    _avstpkl = pickle.load(open(HER / "work" / "avstand.pkl", "rb"))
    avst = _avstpkl["avstand"]
    # Befolkningstyngdepunktene fra 250 m-rutenettet, til etikettplassering
    tyngde = {k: (v[0], v[1]) for k, v in _avstpkl["sentrum"].items()}
    reisetid = json.load(open(HER / "work" / "reisetid.json", encoding="utf-8"))["tider"]

    print("leser Kartverkets kommuneflater …", flush=True)
    sea = sea_outlines()
    tree = shapely.STRtree([sea[k] for k in sea])
    sea_koder = list(sea)
    tilWgs = Transformer.from_crs("EPSG:25833", "EPSG:4326", always_xy=True)

    oversikt = []
    for r in reg["regioner"]:
        senter, koder = r["senter"], r["kommuner"]
        flater = {k: land[k] for k in koder if k in land}
        helhet = unary_union(list(flater.values()))
        rect, s = utsnitt(helhet)
        minx, miny, *_ = helhet.bounds
        x0, y0 = rect.bounds[0], rect.bounds[1]
        tol, minmm = TOL_MM / s, MIN_MM

        kommuner = []
        for k in sorted(koder):
            g = flater.get(k)
            if g is None:
                continue
            andel = 100 * pend.get((senter, k), 0) / max(syss.get((k,), 0), 1)
            tid = reisetid[senter].get(k)
            sone = 0 if k == senter else next(
                (i + 1 for i, t in enumerate(SONER) if tid is not None and tid <= t),
                len(SONER) + 1)
            forenklet = dropp_sma(shapely.make_valid(g.simplify(tol)), s, minmm)
            # Etiketten settes der FOLK bor, ikke der arealet er størst.
            # Stavanger er prøvesteinen: Rennesøy og Finnøy er 58 km² hver,
            # bykjernen mindre, så «største delflate» satte bynavnet ute blant
            # øyene. Befolkningstyngdepunktet fra 250 m-rutenettet peker på
            # byen. Faller det i sjøen mellom øyene — som det gjør i et
            # øyrike — brukes den delflaten som ligger nærmest det, og det er
            # den folkerike.
            pt = None
            if k in tyngde:
                tp = shapely.Point(*tyngde[k])
                if g.contains(tp):
                    pt = tp
                else:
                    deler = shapely.get_parts(g) if g.geom_type == "MultiPolygon" else [g]
                    pt = min(deler, key=lambda q: q.distance(tp)).representative_point()
            if pt is None:
                storst = max(shapely.get_parts(g), key=lambda q: q.area) if g.geom_type == "MultiPolygon" else g
                pt = storst.representative_point()
            kommuner.append({
                "knr": k,
                "navn": idx[k]["navn"],
                "folketall": idx[k]["folketall"],
                "pendlerandel": round(andel, 1),
                "reisetidMin": None if tid is None else round(tid),
                "km": round(avst[senter][k], 1),
                "sone": sone,
                "x": round(pt.x - x0), "y": round(pt.y - y0),
                "ring": ringer(forenklet, x0, y0),
            })

        naere = [c for c in sea_koder if c in land]
        tre2 = shapely.STRtree([sea[c] for c in naere])
        rundt = [naere[i] for i in tre2.query(rect)]
        vann = unary_union([sea[c].intersection(rect) for c in rundt])
        fast = unary_union([land[c] for c in rundt])
        sj = shapely.make_valid(vann.difference(fast))
        sj = dropp_sma(sj, s, minmm)
        sj = shapely.make_valid(sj.simplify(0.5 / s))
        sj = dropp_sma(sj, s, minmm)

        # Regionens ytre omriss, til animasjonen. Morfing mellom to regioner
        # med ulikt antall kommuner gir ingen mening flate for flate — 45 mot
        # 11 lar seg ikke parre. Men silhuetten kan morfes, og det er den
        # figuren leseren kjenner igjen som «Oslo» eller «Bergen».
        omriss = shapely.make_valid(shapely.union_all(
            [shapely.make_valid(land[c["knr"]]) for c in kommuner]))
        omriss = dropp_sma(shapely.make_valid(omriss.simplify(1.5 / s)), s, 1.5)

        lon, lat = tilWgs.transform(*helhet.centroid.coords[0])
        folk = sum(c["folketall"] for c in kommuner)
        per_sone = {}
        for c in kommuner:
            per_sone[c["sone"]] = per_sone.get(c["sone"], 0) + c["folketall"]

        pakke = {
            "senter": senter,
            "senternavn": r["senternavn"],
            "tittel": r["tittel"],
            "soner": SONER,
            "terskelMin": r["terskelMin"],
            "terskelPendling": r["terskelPendling"],
            "origo": [round(x0), round(y0)],
            # arkets utstrekning (sjøen blør helt ut), og landets utstrekning
            # (kartet skaleres til denne). De to er ikke like: rektangelet har
            # slakk, og skalerte vi til det, ville regionen krympe i midten.
            "bbox": [0, 0, round(rect.bounds[2] - x0), round(rect.bounds[3] - y0)],
            "landbbox": [round(helhet.bounds[0] - x0), round(helhet.bounds[1] - y0),
                         round(helhet.bounds[2] - x0), round(helhet.bounds[3] - y0)],
            "folketall": folk,
            "folketallPerSone": {str(k): v for k, v in sorted(per_sone.items())},
            "andelAvNorge": round(100 * folk / sum(v["folketall"] for v in idx.values()), 1),
            "tidsmerker": r.get("tidsmerker", []),
            "kommuner": kommuner,
            "sjo": ringer(sj, x0, y0),
            "omriss": ringer(omriss, x0, y0),
        }
        f = UT / f"{senter}.json"
        f.write_text(json.dumps(pakke, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        oversikt.append({"senter": senter, "senternavn": r["senternavn"],
                         "tittel": r["tittel"], "kommuner": len(kommuner),
                         "folketall": folk})
        print(f"  {r['senternavn']:14} {len(kommuner):3d} kommuner, "
              f"{folk/1000:7.1f} tusen, {f.stat().st_size/1024:5.0f} KB")

    (UT / "regioner.json").write_text(
        json.dumps({"regioner": oversikt}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"skrev {len(oversikt)} pakker til docs/data/")


if __name__ == "__main__":
    main()
