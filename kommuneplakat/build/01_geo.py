"""
Steg 1: kommuneomriss, naboer, nabogrenser, sjø og delområder, i EPSG:25833.

Omrisset er kystklippet (robhop/fylker-og-kommuner, CC BY 4.0 på Kartverkets data).
Naboskap regnes derimot fra Kartverkets uklippede kommuneflater, som går ut til
territorialgrensen — ellers mistes naboer som bare møtes over en fjord.

De to kildene brukes også til to andre ting:

  * Nabogrensene — de korte strekene som deler omlandet i én sektor per nabo —
    er de faktiske fellesgrensene mellom to av kommunens naboer, klippet til en
    smal ring utenfor kommunen. Ekte geometri, ikke stubber på frihånd.

  * Sjøen regnes som Kartverkets flater minus de kystklippede landflatene. Da
    blir fjord og hav blått, mens Sverige, Finland og Russland forblir hvitt —
    et rektangel malt blått under alt som ikke er norsk kommune ville gjort
    nabolandene om til havområder.
"""
import json, pickle, sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import shapely
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent))
from felles import utsnitt, dropp_sma, dropp_korte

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


STUBB_MM = 16.0       # ønsket lengde på nabogrensene, målt på papiret
SJO_MIN_MM = 1.2      # minste øy eller vannflate som tas med, målt på papiret


def nabogrenser(sea, land, nb):
    """Fellesgrensene mellom kommunens naboer, klippet til en ring utenfor den.

    Dette er grensene mellom nabo og nabo, ikke mellom kommunen og naboen, så
    strekene stikker utover fra grensepunktene og deler omlandet i sektorer.
    """
    ut = {}
    for knr, geo in sea.items():
        koder = [n["knr"] for n in nb.get(knr, []) if n["knr"] in sea]
        if len(koder) < 2 or knr not in land:
            ut[knr] = None
            continue
        rect, s = utsnitt(land[knr])
        R = STUBB_MM / s                      # samme lengde på papiret uansett kommune
        ring = geo.buffer(R).difference(geo.buffer(2.0)).intersection(rect)
        if ring.is_empty:
            ut[knr] = None
            continue
        shapely.prepare(ring)
        deler = []
        for i in range(len(koder)):
            for j in range(i + 1, len(koder)):
                felles = sea[koder[i]].intersection(sea[koder[j]])
                if felles.is_empty or felles.length < 50:
                    continue
                biter = felles.intersection(ring)
                if not biter.is_empty:
                    deler.append(biter)
        if not deler:
            ut[knr] = None
            continue
        g = dropp_korte(shapely.line_merge(unary_union(deler)), s, 2.0)
        g = g.simplify(0.3 / s, preserve_topology=False)
        ut[knr] = g if not g.is_empty else None
    return ut


def sjo(sea, land):
    """Sjøflatene i plakatens utsnitt: Kartverkets flater minus kystklippet land."""
    koder = [c for c in sea if c in land]
    tree = shapely.STRtree([sea[c] for c in koder])
    ut = {}
    for knr in land:
        if knr not in sea:
            ut[knr] = None
            continue
        rect, s = utsnitt(land[knr])
        tol = max(20.0, 0.6 / s)             # bakgrunnsvask: sjøen bærer mer forenkling enn omrisset
        nære = [koder[i] for i in tree.query(rect)]
        if not nære:
            ut[knr] = None
            continue
        vann = unary_union([sea[c].intersection(rect) for c in nære])
        fast = unary_union([land[c] for c in nære if c in land])
        v = shapely.make_valid(vann.difference(fast))
        # Først vekk med skjærene, så forenkling: motsatt rekkefølge ville
        # forenklet tusenvis av hull som like etterpå blir kastet.
        v = dropp_sma(v, s, SJO_MIN_MM)
        v = shapely.make_valid(v.simplify(tol, preserve_topology=False))
        v = dropp_sma(v, s, SJO_MIN_MM)
        ut[knr] = v if not v.is_empty else None
    return ut


def inndeling(land):
    """Kommunens indre inndeling: bydel der den finnes, ellers delområde.

    Oslo, Bergen, Stavanger og Trondheim har bydeler, og det er dem folk
    bruker. Delområdene i de fire byene er noe annet: analyseenheter som er
    navngitt etter ett sted inne i seg, men dekker langt mer. Delområdet
    «Fossum» i Oslo har 34 000 bosatte over 8 km²; det Fossum folk mener, er
    et hjørne av det. Tre av Oslos største delområder deler i tillegg navn med
    en bydel uten å være den — delområdet Bjerke har andre grenser enn bydel
    Bjerke. Det er den forvekslingen som er farligst, for den ser riktig ut.

    Bydel kan ikke utledes av grunnkretsnummeret: koden 030101 er delområdet
    «Sentrum 1» i Klass 1 og bydelen «Gamle Oslo» i Klass 103. Koblingen
    hentes derfor fra SSBs korrespondansetabell mellom de to.

    Returnerer (flater, navn, nivå) der nivå er «bydel» eller «delområde».
    """
    p = next(RAW.glob("**/Basisdata_*Grunnkrets_GeoJSON.geojson"), None)
    if p is None:
        raise SystemExit(f"Fant ingen grunnkretsfil i {RAW}")
    g = gpd.read_file(p, engine="pyogrio", columns=["grunnkretsnummer", "kommunenummer"])
    g["gk"] = g.grunnkretsnummer.astype(str).str.zfill(8)
    g["knr"] = g.gk.str[:4]

    korr = json.load(open(RAW / "klass_bydel.json", encoding="utf-8"))["correspondenceMaps"]
    gk_bydel = {x["targetCode"]: (x["sourceCode"], x["sourceName"].strip()) for x in korr}
    bykommuner = {k[:4] for k in gk_bydel}

    klass = json.load(open(RAW / "klass_gk.json", encoding="utf-8"))["codes"]
    do_navn = {c["code"][:6]: c["name"].strip() for c in klass if str(c.get("level")) == "1"}

    flater, navn, nivå = {}, {}, {}
    for knr, part in g.groupby("knr"):
        if knr not in land:
            continue
        bydel = knr in bykommuner
        # Grunnkretser uten kobling ville forsvunnet stille; de skal fanges
        if bydel:
            mangler = [k for k in part.gk if k not in gk_bydel]
            if mangler:
                raise SystemExit(f"{knr}: {len(mangler)} grunnkretser uten bydel, f.eks. {mangler[:3]}")
        part = part.assign(omr=[gk_bydel[k][0] if bydel else k[:6] for k in part.gk])

        clip = land[knr]
        deler = {}
        for kode, sub in part.groupby("omr"):
            geo = shapely.make_valid(unary_union(list(sub.geometry)))
            geo = shapely.make_valid(geo.intersection(clip))
            if geo.is_empty or geo.area < 1000:
                continue
            deler[kode] = geo
        if len(deler) > 1:
            flater[knr] = deler
            nivå[knr] = "bydel" if bydel else "delområde"
            for kode, sub in part.groupby("omr"):
                navn[kode] = gk_bydel[sub.gk.iloc[0]][1] if bydel else do_navn.get(kode, kode)
    return flater, navn, nivå


def main():
    print("1/4 kystklippede omriss …", flush=True)
    land = land_outlines()
    print(f"    {len(land)} kommuner")

    print("2/4 Kartverkets flater (til naboskap) …", flush=True)
    sea = sea_outlines()
    missing = set(land) ^ set(sea)
    if missing:
        print(f"    ADVARSEL: {len(missing)} kommuner finnes bare i én kilde: {sorted(missing)[:8]}")

    print("3/6 naboer …", flush=True)
    nb = neighbours(sea, land)
    counts = [len(v) for v in nb.values()]
    print(f"    median {int(np.median(counts))} naboer, maks {max(counts)}, uten naboer: {sum(1 for c in counts if c == 0)}")

    print("4/6 nabogrenser …", flush=True)
    ng = nabogrenser(sea, land, nb)
    har = sum(1 for v in ng.values() if v is not None and not v.is_empty)
    print(f"    {har} kommuner får grensestreker mellom naboene")

    print("5/6 sjø …", flush=True)
    sj = sjo(sea, land)
    har = sum(1 for v in sj.values() if v is not None and not v.is_empty)
    print(f"    {har} kommuner har sjø i utsnittet")

    print("6/6 bydeler og delområder …", flush=True)
    do, do_navn, do_nivå = inndeling(land)
    byer = [k for k, v in do_nivå.items() if v == "bydel"]
    print(f"    {len(do)} kommuner har mer enn ett område; "
          f"{sum(len(v) for v in do.values())} områder i alt")
    print(f"    {len(byer)} av dem bruker bydel: " +
          ", ".join(f"{k} ({len(do[k])})" for k in sorted(byer)))

    with open(OUT / "geo.pkl", "wb") as fh:
        pickle.dump({"land": land, "naboer": nb, "nabogrenser": ng, "sjo": sj,
                     "omrader": do, "omradenavn": do_navn, "omradenivaa": do_nivå,
                     "fylkesnavn": FYLKESNAVN}, fh)
    print("skrev work/geo.pkl")


if __name__ == "__main__":
    main()
