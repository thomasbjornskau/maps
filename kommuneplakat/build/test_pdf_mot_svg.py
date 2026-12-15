"""Sammenligner PDF-en med SVG-en, piksel for piksel.

PDF-en lages av en omformer som ikke støtter alt SVG kan. Testen ovenfor viser
at filen finnes og har riktig format; denne viser at den faktisk ser lik ut.
Begge tegnes til samme størrelse og trekkes fra hverandre.

Litt avvik er ventet og greit: de to tegnerne kantutjevner ulikt, og skriftene
settes av hver sin motor. Det som skal fanges er ekte forskjeller — manglende
klipping, tekst som har falt ut, en glorie som har blitt til en svart kant.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "build" / "work"
GRENSE_PIKSLER = 0.025        # andel piksler som får skille seg tydelig
GRENSE_SNITT = 6.0            # gjennomsnittlig avvik, 0–255


def main(pdf, svg):
    subprocess.run(["pdftoppm", "-r", "72", "-png", "-f", "1", "-l", "1", str(pdf),
                    str(WORK / "cmp_pdf")], check=True, capture_output=True)
    a = Image.open(WORK / "cmp_pdf-1.png").convert("L")
    subprocess.run(["rsvg-convert", "-w", str(a.width), "-h", str(a.height),
                    "-b", "white", str(svg), "-o", str(WORK / "cmp_svg.png")], check=True)
    b = Image.open(WORK / "cmp_svg.png").convert("L").resize(a.size)

    x, y = np.asarray(a, float), np.asarray(b, float)
    d = np.abs(x - y)
    andel = float((d > 60).mean())
    snitt = float(d.mean())
    print(f"størrelse        {a.size[0]} x {a.size[1]} piksler")
    print(f"tydelig ulike    {andel*100:.2f} %  (grense {GRENSE_PIKSLER*100:.1f} %)")
    print(f"snittavvik       {snitt:.2f}        (grense {GRENSE_SNITT})")

    # Hvor ligger avvikene? Et avvik samlet i ett område er verre enn et
    # jevnt fordelt, som bare er kantutjevning.
    h, w = d.shape
    d4 = d[:h // 4 * 4, :w // 4 * 4]
    rute = d4.reshape(4, h // 4, 4, w // 4).mean(axis=(1, 3))
    print("avvik per fjerdedel av arket:")
    for rad in rute:
        print("   " + "  ".join(f"{v:5.2f}" for v in rad))

    Image.fromarray((255 - np.clip(d * 3, 0, 255)).astype("uint8")).save(WORK / "cmp_diff.png")
    print(f"differansebilde  {WORK / 'cmp_diff.png'}")

    if andel > GRENSE_PIKSLER or snitt > GRENSE_SNITT:
        print("\nAVVIK: PDF-en og SVG-en er for ulike. Se differansebildet.")
        return 1
    print("\nPDF-en og SVG-en viser det samme.")
    return 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1]), Path(sys.argv[2])))
