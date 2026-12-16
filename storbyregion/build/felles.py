"""Plakatens mål og felles geometrihjelp.

Formatet er nær kvadratisk, som SSBs egen «Oslo og omegn». Kartet fyller arket;
tittel, forklaringstekst og legende ligger oppå det.
"""
import shapely

ARK_B, ARK_H, MARG = 500.0, 520.0, 26.0
FOT = 20.0              # plass til www.ssb.no og kildelinjen nederst
SLAKK = 0.06


def kart_omrade():
    return MARG, MARG, ARK_B - 2 * MARG, ARK_H - 2 * MARG - FOT


def utsnitt(geom):
    """Kartutsnittet plakaten viser, i regionens egne koordinater.

    Returnerer (rektangel, s) der s er millimeter per meter. Rektangelet er
    hele arket regnet om til meter, ikke bare kartflaten, fordi sjøen tegnes
    helt ut til kanten.
    """
    minx, miny, maxx, maxy = geom.bounds
    bw, bh = maxx - minx, maxy - miny
    ox, oy, ob, oh = kart_omrade()
    s = min(ob / max(bw, 1.0), oh / max(bh, 1.0))
    offX = ox + (ob - bw * s) / 2
    offY = oy + (oh - bh * s) / 2
    vx, vy = (ARK_B * SLAKK) / s, (ARK_H * SLAKK) / s
    return shapely.box(minx - offX / s - vx,
                       miny - (ARK_H - offY - bh * s) / s - vy,
                       minx + (ARK_B - offX) / s + vx,
                       miny + bh + offY / s + vy), s


def dropp_sma(geom, s, mm):
    """Fjerner flater og hull som blir mindre enn mm × mm på papiret."""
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
