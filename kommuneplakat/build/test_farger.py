"""Validerer plakatens paletter mot fargeblindhet og kontrastkrav.

SSB-diagramstandarden krever at nye paletter valideres med simulering, ikke
på øyemål. Testen svarer på tre spørsmål:

  1. Kan nabotrinnene i kartskalaen skilles, også for fargeblinde?
  2. Kan de to kategoriene i pyramiden skilles, også for fargeblinde?
  3. Har sjøen nok avstand til det lyseste trinnet i skalaen?

Mål: CAM02-UCS (ΔE'), som er bygd for nettopp små fargeforskjeller. Grensene
er satt etter hva som faktisk kreves av flater som ligger inntil hverandre på
et kart, ikke etter en standard med tall for tekst.
"""
import re
import sys
from pathlib import Path

import numpy as np
from colorspacious import cspace_convert, deltaE

# Grensene er ulike fordi jobbene er ulike. Nabotrinn i en sekvensiell skala
# SKAL ligne hverandre — en skala der hvert trinn spratt ut som en egen farge
# ville sluttet å være en skala. Det som bærer lesingen er at lysheten faller
# jevnt og i samme retning for alle synstyper, og at trinn som ikke er naboer
# er tydelig ulike. To kategorier skal derimot leses som to forskjellige ting.
SKILLE_NABOTRINN = 5.0    # nabotrinn, side om side
SKILLE_TOTRINN = 12.0     # trinn med ett trinn imellom
SKILLE_KATEGORI = 20.0    # to kategorier som skal leses som ulike ting
SKILLE_SJO = 8.0          # sjø mot lyseste kartklasse

SYN = {
    "normalt syn": None,
    "protanopi": {"name": "sRGB1+CVD", "cvd_type": "protanomaly", "severity": 100},
    "deuteranopi": {"name": "sRGB1+CVD", "cvd_type": "deuteranomaly", "severity": 100},
    "tritanopi": {"name": "sRGB1+CVD", "cvd_type": "tritanomaly", "severity": 100},
}


def rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def ucs(h, syn):
    c = rgb(h)
    if syn is not None:
        c = cspace_convert(c, syn, "sRGB1").clip(0, 1)
    return cspace_convert(c, "sRGB1", "CAM02-UCS")


def dE(a, b, syn):
    return float(np.linalg.norm(ucs(a, syn) - ucs(b, syn)))


def les_paletter():
    """Leser paletten ut av charts.js, så testen ikke kan komme i utakt med koden."""
    s = (Path(__file__).resolve().parent.parent / "docs" / "js" / "charts.js").read_text(encoding="utf-8")
    cb = {m[1]: re.findall(r"#[0-9a-fA-F]{6}", m[2])
          for m in re.finditer(r"(\w+):\s*(\[[^\]]*\])", s[s.index("const CB"):s.index("export const PALETTER")])
          for m in [(0, m.group(1), m.group(2))]}
    ut = {}
    blokk = s[s.index("export const PALETTER"):s.index("export const STANDARDPALETT")]
    for m in re.finditer(r"(\w+):\s*\{(.*?)\n  \}", blokk, re.S):
        navn, krop = m.group(1), m.group(2)
        skala = re.search(r"skala:\s*CB\.(\w+)", krop)
        ut[navn] = {
            "skala": cb[skala.group(1)],
            "primar": re.search(r'primar:\s*"(#[0-9a-fA-F]{6})"', krop).group(1),
            "sekundar": re.search(r'sekundar:\s*"(#[0-9a-fA-F]{6})"', krop).group(1),
        }
    sjo = re.search(r'sjo:\s*"(#[0-9a-fA-F]{6})"', s).group(1)
    return ut, sjo


def main():
    paletter, sjo = les_paletter()
    feil = []
    for navn, p in paletter.items():
        print(f"\n=== {navn} ===  skala {' '.join(p['skala'])}")
        print(f"    pyramide: menn {p['primar']}  kvinner {p['sekundar']}   sjø {sjo}")
        for synnavn, syn in SYN.items():
            sk = p["skala"]
            trinn = [dE(sk[i], sk[i + 1], syn) for i in range(len(sk) - 1)]
            to = [dE(sk[i], sk[i + 2], syn) for i in range(len(sk) - 2)]
            # Lyshet: J' er første akse i CAM02-UCS. Den må falle hele veien.
            J = [ucs(c, syn)[0] for c in sk]
            fall = all(J[i] > J[i + 1] + 1 for i in range(len(J) - 1))
            kat = dE(p["primar"], p["sekundar"], syn)
            sj = dE(sjo, sk[0], syn)
            merk = []
            if not fall:
                merk.append("lysheten faller ikke jevnt")
            if min(trinn) < SKILLE_NABOTRINN:
                merk.append(f"nabotrinn {min(trinn):.1f}")
            if min(to) < SKILLE_TOTRINN:
                merk.append(f"totrinn {min(to):.1f}")
            if kat < SKILLE_KATEGORI:
                merk.append(f"kategorier {kat:.1f}")
            if sj < SKILLE_SJO:
                merk.append(f"sjø {sj:.1f}")
            status = "FEIL: " + ", ".join(merk) if merk else "ok"
            if merk:
                feil.append(f"{navn}/{synnavn}: {', '.join(merk)}")
            print(f"    {synnavn:14} lyshet {'faller' if fall else 'BRUDD ':6}  "
                  f"nabotrinn {min(trinn):5.1f}  totrinn {min(to):5.1f}  "
                  f"kategorier {kat:5.1f}  sjø {sj:5.1f}   {status}")

    print()
    if feil:
        print("IKKE GODKJENT:")
        for f in feil:
            print("   ", f)
        sys.exit(1)
    print(f"Godkjent: alle {len(paletter)} palettene holder grensene "
          f"({SKILLE_NABOTRINN} / {SKILLE_TOTRINN} / {SKILLE_KATEGORI} / {SKILLE_SJO} ΔE' i CAM02-UCS, og fallende lyshet) "
          f"for normalt syn, protanopi, deuteranopi og tritanopi.")


if __name__ == "__main__":
    main()
