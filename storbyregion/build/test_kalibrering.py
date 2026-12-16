"""Tilpasser kilometer til minutter mot kjøretidene på SSBs Oslo-plakat.

Dette er den eneste fasiten som finnes. Sju punkter er få, så testen skriver
ut hvert enkelt avvik i stedet for bare en samlet R² — en modell som bommer
tjue minutter på ett sted, men treffer snittet, er ikke god nok til å avgjøre
om en kommune er med på plakaten eller ikke.
"""
import pickle
import sys
from pathlib import Path

import numpy as np

HER = Path(__file__).resolve().parent
MAKS_AVVIK = 10        # minutter; mer enn dette på ett punkt er ikke godt nok


def main():
    d = pickle.load(open(HER / "work" / "avstand.pkl", "rb"))
    km = np.array([d["avstand"]["0301"][k] for k, _, _ in d["fasit"]])
    min_ = np.array([float(m) for _, _, m in d["fasit"]])

    # Rett linje gjennom punktene. Konstantleddet fanger bytid i hver ende:
    # de første kilometrene ut av Oslo går tregere enn de siste på E18.
    A = np.vstack([km, np.ones_like(km)]).T
    (b, a), *_ = np.linalg.lstsq(A, min_, rcond=None)
    anslag = a + b * km
    avvik = anslag - min_
    ss = 1 - ((avvik ** 2).sum() / ((min_ - min_.mean()) ** 2).sum())

    print(f"minutter = {a:.1f} + {b:.3f} x km over land")
    print(f"altså {60/b:.0f} km/t i snitt, pluss {a:.0f} minutter fast\n")
    print(f"{'kommune':28} {'km':>6} {'fasit':>6} {'modell':>7} {'avvik':>6}")
    for (knr, navn, m), k, s, e in zip(d["fasit"], km, anslag, avvik):
        flagg = "  <-- for stort" if abs(e) > MAKS_AVVIK else ""
        print(f"  {navn:26} {k:6.1f} {m:6.0f} {s:7.1f} {e:+6.1f}{flagg}")
    print(f"\nR² = {ss:.3f}, største avvik {np.abs(avvik).max():.1f} min, "
          f"typisk {np.abs(avvik).mean():.1f} min")

    if np.abs(avvik).max() > MAKS_AVVIK:
        print(f"\nIKKE GODKJENT: et punkt bommer mer enn {MAKS_AVVIK} minutter.")
        return 1
    print(f"\nGodkjent: alle sju innenfor {MAKS_AVVIK} minutter.")
    print(f"MERK: vannstraffen ({d['vannstraff']}x) er ikke med i denne testen. "
          f"Oslo-plakaten\nhar ingen kryssing av betydning, så den delen av "
          f"modellen er ikke validert.")
    np.save(HER / "work" / "kalibrering.npy", np.array([a, b]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
