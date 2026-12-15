"""Felles geometrihjelp for byggestegene.

Plakatens oppsett står her fordi to ting avhenger av det: hvor stort utsnitt
kartet viser, og hvor smått noe kan bli før det ikke lenger er verdt å ta med.
Holdes i takt med docs/js/poster.js.
"""
import shapely

ARK_B, ARK_H, MARG = 500.0, 700.0, 30.0
FOT_RESERVE = 34.0      # kildelinjer og logo nederst
LUFT = 12.0             # mellom kartet og grafene
NAVNEPLASS = 26.0       # rom til nabonavn rundt kommunen
BAND_H = 132.0          # grafbåndet nederst
KOL_B = 170.0           # grafkolonnen til høyre
SLAKK = 0.08            # litt ekstra, så små endringer i oppsettet ikke blottlegger hjørner


def kart_omrade(layout):
    """Flaten kartet får, uten grafene. Tittelen ligger oppå, grafene ikke."""
    bunn = ARK_H - MARG - FOT_RESERVE
    if layout == "bunn":
        return MARG, MARG, ARK_B - 2 * MARG, bunn - BAND_H - LUFT - MARG
    return MARG, MARG, ARK_B - 2 * MARG - KOL_B - LUFT, bunn - MARG


def velg_layout(bw, bh):
    """Grafene i et bånd nederst, eller i en kolonne til høyre.

    Valget tas av kartet: begge oppsettene prøves, og det som gir størst
    målestokk vinner. En bred eller kvadratisk kommune får båndet nederst;
    en avlang kommune som Larvik, 27 × 60 km, får kolonnen til høyre, der
    arket er høyt og smalt akkurat som kommunen.
    """
    best = None
    for layout in ("bunn", "hoyre"):
        ox, oy, ob, oh = kart_omrade(layout)
        s = min((ob - 2 * NAVNEPLASS) / max(bw, 1.0),
                (oh - 2 * NAVNEPLASS) / max(bh, 1.0))
        if best is None or s > best[1]:
            best = (layout, s, ox, oy, ob, oh)
    return best


def utsnitt(geom):
    """Kartutsnittet plakaten faktisk viser, i kommunens egne koordinater.

    Returnerer (rektangel, s) der s er millimeter per meter. Sjøen tegnes
    under hele arket, så rektangelet er hele plakaten regnet om til meter,
    ikke bare kartflaten.
    """
    minx, miny, maxx, maxy = geom.bounds
    bw, bh = maxx - minx, maxy - miny
    _, s, ox, oy, ob, oh = velg_layout(bw, bh)
    offX = ox + (ob - bw * s) / 2
    offY = oy + (oh - bh * s) / 2
    vx, vy = (ARK_B * SLAKK) / s, (ARK_H * SLAKK) / s
    return shapely.box(minx - offX / s - vx,
                       miny - (ARK_H - offY - bh * s) / s - vy,
                       minx + (ARK_B - offX) / s + vx,
                       miny + bh + offY / s + vy), s


def dropp_sma(geom, s, mm):
    """Fjerner flater og hull som blir mindre enn mm × mm på papiret.

    Et skjær på 0,4 millimeter er en flekk, ikke en øy, og i en skjærgårds-
    kommune er det tusener av dem. Å ta dem med koster mer i datamengde enn
    hele resten av plakaten, og synes ikke. Dette er generalisering, ikke
    sløyfing av data: terskelen er knyttet til plakatens målestokk, så den
    følger kommunen.
    """
    if geom is None or geom.is_empty:
        return geom
    terskel = (mm / s) ** 2
    deler = []
    for poly in shapely.get_parts(geom) if geom.geom_type.startswith("Multi") else [geom]:
        if poly.geom_type != "Polygon" or poly.is_empty or poly.area < terskel:
            continue
        hull = [r for r in poly.interiors if shapely.Polygon(r).area >= terskel]
        deler.append(shapely.Polygon(poly.exterior, hull))
    if not deler:
        return shapely.Polygon()
    return shapely.make_valid(deler[0] if len(deler) == 1 else shapely.MultiPolygon(deler))


def dropp_korte(geom, s, mm):
    """Fjerner linjestumper som blir kortere enn mm på papiret."""
    if geom is None or geom.is_empty:
        return geom
    terskel = mm / s
    deler = [p for p in (shapely.get_parts(geom) if geom.geom_type.startswith("Multi") else [geom])
             if p.geom_type == "LineString" and p.length >= terskel]
    if not deler:
        return shapely.LineString()
    return deler[0] if len(deler) == 1 else shapely.MultiLineString(deler)
