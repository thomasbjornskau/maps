"""Felles geometrihjelp for byggestegene.

Plakatens oppsett står her fordi to ting avhenger av det: hvor stort utsnitt
kartet viser, og hvor smått noe kan bli før det ikke lenger er verdt å ta med.
Holdes i takt med docs/js/poster.js.
"""
import shapely

ARK_B, ARK_H, MARG = 500.0, 700.0, 30.0
FOT_RESERVE, TITTEL_KLARING, NAVNEPLASS = 34.0, 26.0, 26.0
SLAKK = 0.08          # litt ekstra, så små endringer i oppsettet ikke blottlegger hjørner


def utsnitt(geom):
    """Kartutsnittet plakaten faktisk viser, i kommunens egne koordinater.

    Returnerer (rektangel, s) der s er millimeter per meter. Et langt, smalt
    Larvik får plass til 14 km sjø på hver side; et kompakt Oslo nesten ingen.
    """
    minx, miny, maxx, maxy = geom.bounds
    bw, bh = maxx - minx, maxy - miny
    omr_b, omr_h = ARK_B - 2 * MARG, ARK_H - 2 * MARG - FOT_RESERVE
    s = min((omr_b - 2 * NAVNEPLASS) / max(bw, 1.0),
            (omr_h - TITTEL_KLARING - 2 * NAVNEPLASS) / max(bh, 1.0))
    offX = MARG + (omr_b - bw * s) / 2
    offY = MARG + (omr_h - bh * s) / 2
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
