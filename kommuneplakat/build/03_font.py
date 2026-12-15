"""Steg 3: Open Sans som statiske, nedkortede skrifter til PDF-en.

PDF-en lages i nettleseren. Skal trykkeriet få riktig skrift, må den ligge inne
i filen — en PDF som bare navngir «Open Sans» blir satt i Helvetica hos den som
åpner den, og da stemmer verken bredder eller linjebrudd med plakaten.

Tre ting skjer her:

  1. Open Sans er en variabel skrift. jsPDF kan ikke bygge inn variable
     skrifter, så vektene 400, 600 og 700 skjæres ut som faste snitt.
  2. Hvert snitt kortes ned til de tegnene plakaten faktisk bruker. Hele
     Open Sans er ~500 KB per vekt; nedkortet er det rundt 20.
  3. Snittene legges som base64 i docs/js/font.js, så nettleseren slipper et
     ekstra nedlastingssteg og PDF-en kan lages uten nett.

Open Sans er SIL OFL 1.1. Lisensen følger med i docs/fonts/OFL.txt.
"""
import base64
import shutil
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
KILDE = Path("/usr/share/fonts/truetype/google-fonts/ofl/opensans")
UT_JS = ROOT / "docs" / "js" / "font.js"
UT_LIS = ROOT / "docs" / "fonts"

VEKTER = {400: "normal", 600: "semibold", 700: "bold"}

# Tegnene plakaten kan trenge: norsk og samisk alfabet, tall, og de symbolene
# koordinater, enheter og kildelinjer bruker.
TEGN = (
    "abcdefghijklmnopqrstuvwxyzæøå"
    "ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ"
    "áÁčČđĐŋŊšŠŧŦžŽüÜöÖäÄéÉèÈ"
    "0123456789"
    " .,;:!?'\"()[]{}/\\&%+-–—·•*#@_"
    "°′″<>=|~^$€"
    "²³"
    " ’‘“”−"
)


def main():
    kilde = KILDE / "OpenSans[wdth,wght].ttf"
    if not kilde.exists():
        raise SystemExit(f"Fant ikke {kilde}. Installer Open Sans, eller pek KILDE et annet sted.")

    UT_LIS.mkdir(parents=True, exist_ok=True)
    shutil.copy(KILDE / "OFL.txt", UT_LIS / "OFL.txt")

    deler = []
    for vekt, navn in VEKTER.items():
        f = TTFont(kilde)
        # Fast snitt: full bredde, ønsket vekt
        f = instancer.instantiateVariableFont(f, {"wdth": 100, "wght": vekt}, inplace=True)
        opt = subset.Options(layout_features=["kern", "liga"], notdef_outline=True,
                             recalc_bounds=True, drop_tables=["DSIG"])
        s = subset.Subsetter(options=opt)
        s.populate(text=TEGN)
        s.subset(f)
        ut = ROOT / "build" / "work" / f"OpenSans-{navn}.ttf"
        ut.parent.mkdir(parents=True, exist_ok=True)
        f.save(ut)
        b = ut.read_bytes()
        print(f"  {navn:9} vekt {vekt}  {len(b)/1024:5.1f} KB  "
              f"({len(f.getGlyphOrder())} tegn)")
        deler.append((navn, vekt, base64.b64encode(b).decode("ascii")))

    js = ['// Open Sans, nedkortet til plakatens tegnsett og bygd inn i PDF-en.',
          '// Skrevet av build/03_font.py — ikke rediger for hånd.',
          '//',
          '// Open Sans er laget av Steve Matteson og utgitt under SIL Open Font',
          '// License 1.1. Lisensteksten ligger i docs/fonts/OFL.txt og må følge med',
          '// hvis skriftfilene distribueres videre.',
          '',
          'export const FONTER = [']
    for navn, vekt, b64 in deler:
        js.append(f'  {{ fil: "OpenSans-{navn}.ttf", navn: "OpenSans", stil: "normal", vekt: {vekt},')
        js.append(f'    data: "{b64}" }},')
    js.append('];')
    UT_JS.write_text("\n".join(js) + "\n", encoding="utf-8")
    kb = UT_JS.stat().st_size / 1024
    print(f"skrev docs/js/font.js — {kb:.0f} KB, lastes bare når noen ber om PDF")


if __name__ == "__main__":
    main()
