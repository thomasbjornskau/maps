"""
Steg 2: én datapakke per kommune, til docs/data/kommune/<knr>.json.

Alt ligger i EPSG:25833 (meter), så plakaten kan tegnes rett fra tallene uten
videre projisering. Rutenettet tas med inntil BUFFER meter utenfor kommunen,
slik at tetthetsflaten nær grensa regnes av faktiske naboer og ikke av et
tomrom; selve tegningen klippes mot kommuneomrisset.
"""
import csv, json, math, pickle, re
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from felles import utsnitt, dropp_sma

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "build" / "input"
WORK = ROOT / "build" / "work"
OUT = ROOT / "docs" / "data" / "kommune"
WORK.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

BUFFER = 3000          # meter rutenett utenfor kommunen
GRID = 250             # SSBs rutestørrelse
ALDERSTEG = 5          # år per trinn i pyramiden
MAKS_ALDER = 100       # siste gruppe er «100+»
MIN_DO_AREAL = 0.02    # andel av kommunens areal: nok alene for et tynt befolket delområde
MIN_DO_BOSATTE = 150   # bosatte: nok alene for et lite, men folkerikt delområde
MAKS_DELOMRADER = 15   # flest navn en plakat bærer
OMRISS_MIN_MM = 0.45   # minste øy i kommuneomrisset, målt på papiret
DO_MIN_MM = 0.8        # minste delområdeflate, målt på papiret


def les_rutenett(path):
    """SSBs rute-ID koder nedre venstre hjørne i EPSG:25833."""
    xs, ys, ps = [], [], []
    with open(path, encoding="utf-8-sig", newline="") as fh:
        rd = csv.reader(fh, delimiter=";")
        head = next(rd)
        cols = {c.lower().strip(): i for i, c in enumerate(head)}
        ic = next(i for c, i in cols.items() if c.startswith("ssbid"))
        pc = next(i for c, i in cols.items() if c.startswith("pop"))
        for row in rd:
            if not row:
                continue
            rid = int(row[ic])
            xs.append(rid // 10**7 - 2_000_000)
            ys.append(rid % 10**7)
            ps.append(int(row[pc]))
    return np.array(xs, np.int64), np.array(ys, np.int64), np.array(ps, np.int32)


def les_folketall(path):
    """Folketall per år, med 0 lest som manglende tall.

    SSBs aggregering «Kommuner 2024, sammenslåtte tidsserier» bakdaterer ikke
    kommuner som er satt sammen av DELER av en oppdelt kommune — en sum krever
    hele kommuner. 17 av 357 får derfor 0 for årene før sammenslåingen: Narvik
    og Hamarøy fra 2020 (Tysfjord ble delt), Heim, Hitra og Orkland fra 2020
    (Snillfjord ble delt i tre), og tilsvarende ved reformene i 1964 og 1977.

    Ingen norsk kommune har hatt null bosatte. Nullen er altså et hull, ikke en
    verdi, og må leses som et hull — ellers tegner plakaten en kurve langs
    bunnen i sytti år og påstår noe som ikke er sant.
    """
    serier, aar = {}, None
    with open(path, encoding="utf-8-sig", newline="") as fh:
        rd = csv.reader(fh)
        head = next(rd)
        aar = [int(re.search(r"(\d{4})", c).group(1)) for c in head[1:]]
        for row in rd:
            m = re.fullmatch(r"K_(\d{4})", row[0])
            if not m:
                continue
            vals = []
            for v in row[1:]:
                v = v.strip()
                tomt = not v or v in ("..", ".", ":", "-") or v == "0"
                vals.append(None if tomt else int(v))
            serier[m.group(1)] = vals
    return aar, serier


def les_pyramide(path):
    """Lang form: Region, Kjonn, Alder, Personer. Kjonn 1 = menn, 2 = kvinner."""
    ng = MAKS_ALDER // ALDERSTEG + 1
    data = defaultdict(lambda: {"m": [0] * ng, "k": [0] * ng})
    with open(path, encoding="utf-8-sig", newline="") as fh:
        rd = csv.reader(fh)
        next(rd)
        for row in rd:
            if len(row) < 4:
                continue
            reg = row[0].strip()
            if not re.fullmatch(r"\d{4}", reg):
                continue
            v = row[3].strip()
            if not v or v in ("..", ".", ":", "-"):
                continue
            alder = int(row[2].strip().rstrip("+") or 0)
            g = min(alder // ALDERSTEG, ng - 1)
            data[reg]["m" if row[1].strip() == "1" else "k"][g] += int(v)
    return data


BRUDD_OPP = 1.25       # årlig vekst over dette er ikke vekst
BRUDD_NED = 0.80       # tilsvarende nedgang


def les_endringsaar(path):
    """År da dagens kommuner ble berørt av en grenseendring, fra SSBs Klass 131.

    Kodene bytter over tid — Tromsø var 1902 i 1964 og er 5501 i dag — så
    kjeden følges bakover: hver endring peker en gammel kode på en nyere, og
    til slutt på en kode som finnes i dag. Da kan et hopp i folketallsserien
    sjekkes mot registeret i stedet for å gjettes ut fra kurven.
    """
    c = sorted(json.load(open(path, encoding="utf-8"))["codeChanges"],
               key=lambda x: x["changeOccurred"], reverse=True)
    spor, aar = {}, defaultdict(set)
    for x in c:
        ny, gml = x["newCode"], x["oldCode"]
        i_dag = spor.get(ny, ny)
        spor[gml] = i_dag
        aar[int(x["changeOccurred"][:4])].add(i_dag)
    return aar


def finn_brudd(aar, verdier, endringsaar, knr):
    """Årstall der serien hopper OG Klass bekrefter en grenseendring.

    Et hopp alene er ikke bevis, og et registrert vedtak alene er ikke et
    brudd i tallene. Bare der begge peker samme vei settes merket, slik at
    plakaten kan si hva som skjedde uten å gjette.
    """
    ut = []
    for i in range(1, len(verdier)):
        a, b = verdier[i - 1], verdier[i]
        if not a or b is None:
            continue
        r = b / a
        if (r > BRUDD_OPP or r < BRUDD_NED) and knr in endringsaar.get(aar[i], ()):
            ut.append(aar[i])
    return ut


def forenkle(geo, tol):
    g = shapely.make_valid(geo.simplify(tol, preserve_topology=True))
    return g if not g.is_empty else geo


def ringer(geo, x0, y0, nd=0):
    """Polygoner som lister av [x, y] relativt til (x0, y0), i meter.

    Hele meter holder: på en 500 mm bred plakat over en kommune på 40 km er
    én meter 0,0125 mm. Desimalen kostet rundt en femdel av datamengden.
    """
    ut = []
    for poly in shapely.get_parts(geo) if geo.geom_type == "MultiPolygon" else [geo]:
        if poly.geom_type != "Polygon" or poly.is_empty:
            continue
        for ring in [poly.exterior, *poly.interiors]:
            c = np.asarray(ring.coords)
            if len(c) < 4:
                continue
            ut.append([[round(float(a - x0), nd), round(float(b - y0), nd)] for a, b in c])
    return ut


def linjer(geo, x0, y0, nd=0):
    """Linjer som lister av [x, y] relativt til (x0, y0), i meter."""
    if geo is None or geo.is_empty:
        return []
    ut = []
    for part in shapely.get_parts(geo) if geo.geom_type.startswith("Multi") or geo.geom_type == "GeometryCollection" else [geo]:
        if part.geom_type == "LineString":
            c = np.asarray(part.coords)
            if len(c) >= 2:
                ut.append([[round(float(a - x0), nd), round(float(b - y0), nd)] for a, b in c])
        elif part.geom_type in ("MultiLineString", "GeometryCollection"):
            ut += linjer(part, x0, y0, nd)
    return ut


def grader(lon, lat):
    def d(v, pos, neg):
        h = pos if v >= 0 else neg
        v = abs(v)
        g = int(v)
        m = int(round((v - g) * 60))
        if m == 60:
            g, m = g + 1, 0
        return f"{g}°{m:02d}' {h}"
    return d(lat, "N", "S"), d(lon, "Ø", "V")


def main():
    geo = pickle.load(open(WORK / "geo.pkl", "rb"))
    land, naboer, delomr, fylkesnavn = geo["land"], geo["naboer"], geo["delomrader"], geo["fylkesnavn"]
    nabogrenser, sjoflater = geo.get("nabogrenser", {}), geo.get("sjo", {})

    navn = {}
    import json as _json
    for f in _json.load(open(RAW / "kom_L.geojson", encoding="utf-8"))["features"]:
        p = f["properties"]
        navn[str(p["kommunenummer"]).zfill(4)] = p["kommunenavn"]

    klass = _json.load(open(RAW / "klass_gk.json", encoding="utf-8"))
    donavn = {c["code"][:6]: c["name"].strip()
              for c in klass["codes"] if str(c.get("level")) == "1"}

    print("leser rutenett …", flush=True)
    rute_fil = sorted(RAW.glob("*befolkning_250m_*.csv"))
    if not rute_fil:
        raise SystemExit(f"Fant ingen *befolkning_250m_*.csv i {RAW} — se build/input/LES_MEG.txt")
    gx, gy, gp = les_rutenett(rute_fil[-1])
    print(f"    kilde: {rute_fil[-1].name}")
    print(f"    {len(gx)} ruter, {gp.sum()} bosatte")

    aar, folketall = les_folketall(RAW / "folketall.csv")
    print(f"    folketall {aar[0]}–{aar[-1]} for {len(folketall)} kommuner")
    pyr = les_pyramide(RAW / "pyramide2026.csv")
    print(f"    pyramide for {len(pyr)} regioner")
    endringsaar = les_endringsaar(RAW / "klass_endringer.json")
    print(f"    Klass 131: grenseendringer i {len(endringsaar)} år")

    to_ll = Transformer.from_crs(25833, 4326, always_xy=True)
    skrevet, mangler = 0, defaultdict(list)

    for knr in sorted(land):
        geom = land[knr]
        minx, miny, maxx, maxy = geom.bounds
        # Forenklingen måles på papiret, ikke i meter: en tredels millimeter er
        # like usynlig på Oslo som på Kautokeino, men svært ulikt i meter.
        _, s_mm = utsnitt(geom)
        tol = 0.3 / s_mm

        # Senterpunkt: inne i den største landflaten
        parts = [p for p in shapely.get_parts(geom) if p.geom_type == "Polygon"]
        biggest = max(parts, key=lambda p: p.area) if parts else geom
        cp = biggest.representative_point()
        lon, lat = to_ll.transform(cp.x, cp.y)

        x0, y0 = minx, miny

        # Rutenett innenfor kommunen + buffer
        sel = ((gx >= minx - BUFFER) & (gx <= maxx + BUFFER) &
               (gy >= miny - BUFFER) & (gy <= maxy + BUFFER))
        idx = np.nonzero(sel)[0]
        ruter = []
        if len(idx):
            omr = geom.buffer(BUFFER)
            shapely.prepare(omr)
            cx = gx[idx] + GRID / 2
            cy = gy[idx] + GRID / 2
            inne = shapely.contains_xy(omr, cx, cy)
            for j, keep in zip(idx, inne):
                if keep:
                    ruter.append([int(gx[j] - x0), int(gy[j] - y0), int(gp[j])])

        # Bosatte i selve kommunen (uten buffer), til kontroll og til delområdene
        shapely.prepare(geom)
        inni = [c for c in ruter if shapely.contains_xy(geom, x0 + c[0] + GRID / 2, y0 + c[1] + GRID / 2)]
        bosatte_rute = sum(c[2] for c in inni)

        # Delområder rangeres på folketall, ikke areal: i en by er alle delområder
        # små mot kommunens areal, men det er folketallet som bærer en plakat.
        dos = []
        if knr in delomr:
            cand = []
            for kode, g in delomr[knr].items():
                shapely.prepare(g)
                pop = sum(c[2] for c in inni
                          if shapely.contains_xy(g, x0 + c[0] + GRID / 2, y0 + c[1] + GRID / 2))
                cand.append((pop, kode, g))
            cand.sort(key=lambda t: -t[0])
            for pop, kode, g in cand[:MAKS_DELOMRADER]:
                if pop < MIN_DO_BOSATTE and g.area < MIN_DO_AREAL * geom.area:
                    continue
                rp = g.representative_point()
                dos.append({
                    "kode": kode,
                    "navn": donavn.get(kode, kode),
                    "x": round(rp.x - x0, 1), "y": round(rp.y - y0, 1),
                    "areal": round(g.area / 1e6, 2),
                    "bosatte": pop,
                    "ring": ringer(dropp_sma(forenkle(g, tol * 1.5), s_mm, DO_MIN_MM), x0, y0),
                })
            dos.sort(key=lambda d: -d["bosatte"])

        nb = []
        for n in naboer.get(knr, []):
            if n["knr"] not in navn:
                continue
            nb.append({
                "knr": n["knr"], "navn": navn[n["knr"]],
                "fylke": fylkesnavn.get(n["knr"][:2], ""),
                "annetFylke": n["knr"][:2] != knr[:2],
                "x": round(n["x"] - x0, 1), "y": round(n["y"] - y0, 1),
                "ux": n["ux"], "uy": n["uy"], "lengde": n["lengde"],
            })

        if knr not in folketall:
            mangler["folketall"].append(knr)
        if knr not in pyr:
            mangler["pyramide"].append(knr)

        latd, lond = grader(lon, lat)
        pakke = {
            "knr": knr, "navn": navn[knr],
            "fylke": fylkesnavn.get(knr[:2], ""), "fylkesnr": knr[:2],
            "senter": {"lon": round(lon, 5), "lat": round(lat, 5), "tekst": f"{latd}  {lond}"},
            "origo": [round(x0, 1), round(y0, 1)],
            "bbox": [0, 0, round(maxx - x0, 1), round(maxy - y0, 1)],
            "areal": round(geom.area / 1e6, 1),
            "bosatteIRuter": bosatte_rute,
            "omriss": ringer(dropp_sma(forenkle(geom, tol), s_mm, OMRISS_MIN_MM), x0, y0),
            "sjo": ringer(sjoflater.get(knr), x0, y0) if sjoflater.get(knr) is not None else [],
            "nabogrenser": linjer(nabogrenser.get(knr), x0, y0),
            "delomrader": dos,
            "naboer": nb,
            "rutenett": ruter,
            "rutestorrelse": GRID,
            "folketall": {"aar": aar, "verdier": folketall.get(knr),
                          "brudd": finn_brudd(aar, folketall.get(knr) or [], endringsaar, knr)},
            "pyramide": {"steg": ALDERSTEG, "maks": MAKS_ALDER, **(pyr.get(knr) or {"m": [], "k": []})},
        }
        with open(OUT / f"{knr}.json", "w", encoding="utf-8") as fh:
            json.dump(pakke, fh, ensure_ascii=False, separators=(",", ":"))
        skrevet += 1

    # Indeks for nedtrekkslista
    index = [{"knr": k, "navn": navn[k], "fylke": fylkesnavn.get(k[:2], ""),
              "folketall": (folketall.get(k) or [None])[-1]} for k in sorted(land)]
    index.sort(key=lambda d: (d["fylke"], d["navn"]))
    with open(OUT.parent / "kommuner.json", "w", encoding="utf-8") as fh:
        json.dump({"oppdatert": aar[-1], "kommuner": index}, fh, ensure_ascii=False, separators=(",", ":"))

    nb = sum(1 for k in land if finn_brudd(aar, folketall.get(k) or [], endringsaar, k))
    print(f"    {nb} kommuner har brudd i folketallsserien som Klass bekrefter")
    sizes = sorted((OUT / f"{k}.json").stat().st_size for k in land)
    print(f"skrev {skrevet} pakker — median {sizes[len(sizes)//2]/1024:.0f} KB, "
          f"største {sizes[-1]/1024:.0f} KB, i alt {sum(sizes)/1e6:.1f} MB")
    for k, v in mangler.items():
        print(f"ADVARSEL mangler {k} for {len(v)}: {v[:6]}")


if __name__ == "__main__":
    main()
