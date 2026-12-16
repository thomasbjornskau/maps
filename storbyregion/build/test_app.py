"""Nettlesertest av appen, inkludert PDF-en.

Node-testene fanger ikke bare modulnavn som nettleseren ikke kan slå opp.
Derfor kjøres appen her i ekte Chromium, med konsollfeil som testresultat.
"""
import re
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
UT = ROOT / "build"
PUNKT_PER_MM = 72 / 25.4

srv = subprocess.Popen([sys.executable, "-m", "http.server", "8771", "-d", str(ROOT / "docs")],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(2)
avvik = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1500, "height": 1000})
        feil = []
        pg.on("console", lambda m: feil.append(f"[{m.type}] {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e: feil.append(f"[pageerror] {e}"))

        pg.goto("http://localhost:8771/?r=4601", wait_until="domcontentloaded")
        pg.wait_for_selector("#plakat svg", timeout=20000)
        time.sleep(1.5)
        print("tittel:            ", pg.title())
        print("faktaboks:         ", pg.eval_on_selector("#fakta h2", "e => e.textContent"))
        print("stier i svg:       ", pg.eval_on_selector_all("#plakat svg path", "e => e.length"))
        print("tegnetid:          ", pg.eval_on_selector("#plakat", "e => e.dataset.ms"), "ms")
        pg.screenshot(path=str(UT / "app.png"))

        pg.select_option("#region", "5501")
        pg.wait_for_timeout(2500)
        etter = pg.eval_on_selector("#fakta h2", "e => e.textContent")
        print("etter bytte:       ", etter)
        if "Tromsø" not in etter:
            avvik.append(f"regionbyttet virket ikke, fikk {etter}")
        pg.uncheck("#swTall")
        pg.wait_for_timeout(1200)
        pg.check("#swTall")
        pg.wait_for_timeout(1200)

        t0 = time.time()
        with pg.expect_download(timeout=120000) as nedl:
            pg.click("#lastPdf")
        d = nedl.value
        pdf = UT / "work" / "test.pdf"
        pdf.parent.mkdir(parents=True, exist_ok=True)
        d.save_as(str(pdf))
        print(f"pdf:                {d.suggested_filename}  "
              f"{pdf.stat().st_size/1024:.0f} KB  {time.time()-t0:.1f} s")
        rå = pdf.read_bytes()
        if not rå.startswith(b"%PDF"):
            avvik.append("filen er ikke en PDF")
        m = re.search(rb"/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)", rå)
        if m:
            bredde, høyde = float(m.group(3)) / PUNKT_PER_MM, float(m.group(4)) / PUNKT_PER_MM
            print(f"sidestørrelse:      {bredde:.0f} x {høyde:.0f} mm")
            if abs(bredde - 500) > 1 or abs(høyde - 520) > 1:
                avvik.append(f"feil sidestørrelse: {bredde:.0f} x {høyde:.0f} mm")
        else:
            avvik.append("fant ingen MediaBox i PDF-en")
        ut = subprocess.run(["pdffonts", str(pdf)], capture_output=True, text=True)
        innebygd = [l.split() for l in ut.stdout.splitlines()[2:] if l.strip() and "yes" in l]
        print("innebygde skrifter:", {" ".join(l[:2]) for l in innebygd} or "ingen")
        if not any("Open" in " ".join(l) for l in innebygd):
            avvik.append("Open Sans er ikke bygd inn i PDF-en")

        ekte = [f for f in feil if "ERR_TUNNEL_CONNECTION_FAILED" not in f and "fonts.googleapis" not in f]
        print("konsollfeil:       ", ekte or "ingen (ventet: blokkert skriftnedlasting)")
        avvik += ekte
        b.close()
finally:
    srv.terminate()

print()
if avvik:
    print("AVVIK:")
    for a in avvik:
        print("   ", a)
    sys.exit(1)
print("Appen og PDF-en virker.")
