"""Nettlesertest av appen, inkludert PDF-en.

Node-testene fanger ikke alt. Forrige gang slapp en bar modulreferanse gjennom
alle byggetestene og brakk appen i nettleseren, fordi Node fant pakken i
node_modules mens nettleseren ikke kan slå opp bare navn. Derfor kjøres appen
her i ekte Chromium, med konsollfeil som testresultat.

PDF-en lastes ned og kontrolleres: at filen er en PDF, at den har riktig
sidestørrelse i punkter, og at Open Sans faktisk ligger inne i den.
"""
import re
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
UT = ROOT / "build"
PUNKT_PER_MM = 72 / 25.4          # 500 × 700 mm = 1417 × 1984 pt

srv = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "-d", str(ROOT / "docs")],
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

        pg.goto("http://localhost:8765/?k=1120", wait_until="domcontentloaded")
        pg.wait_for_selector("#plakat svg", timeout=20000)
        time.sleep(1.5)
        print("tittel:            ", pg.title())
        print("stier i svg:       ", pg.eval_on_selector_all("#plakat svg path", "e => e.length"))
        print("faktaboks:         ", pg.eval_on_selector("#fakta h2", "e => e.textContent"))
        print("tegnetid:          ", pg.eval_on_selector("#plakat", "e => e.dataset.ms"), "ms")
        print("fargevalg:         ", pg.eval_on_selector_all(".palett", "e => e.map(x => x.dataset.palett)"))
        pg.screenshot(path=str(UT / "app.png"))

        # Bytt palett og se at kartflatene faktisk skifter farge. Teller hvilke
        # fyllfarger som finnes i plakaten, i stedet for å peke på ett bestemt
        # element — strukturen i SVG-en endrer seg når laginndelingen endres,
        # og testen skal ikke knekke av det.
        farger = "e => [...new Set([...e.querySelectorAll('path[fill^=\"#\"]')]" \
                 ".map(p => p.getAttribute('fill')))].sort().join(' ')"
        før = pg.eval_on_selector("#plakat svg", farger)
        pg.click('.palett[data-palett="rodgul"]')
        pg.wait_for_timeout(2000)
        etter = pg.eval_on_selector("#plakat svg", farger)
        print(f"palettbytte:        {len(før.split())} farger -> {len(etter.split())} farger")
        if før == etter:
            avvik.append("palettbyttet endret ikke kartfargene")
        if "#bd0026" not in etter:
            avvik.append(f"rød-gul palett ga ikke forventet mørk rød — fikk {etter}")
        pg.click('.palett[data-palett="gronn"]')
        pg.wait_for_timeout(1500)

        # Bytt kommune og slå av et lag
        pg.select_option("#kommune", "5001")
        pg.wait_for_timeout(2500)
        pg.uncheck("#swDel")
        pg.wait_for_timeout(1500)
        print("etter bytte:       ", pg.eval_on_selector("#fakta h2", "e => e.textContent"))
        pg.check("#swDel")
        pg.uncheck("#swSjo")
        pg.wait_for_timeout(1500)
        print("uten sjø, stier:   ", pg.eval_on_selector_all("#plakat svg path", "e => e.length"))
        pg.check("#swSjo")
        pg.wait_for_timeout(1500)
        pg.screenshot(path=str(UT / "app2.png"))

        # PDF: last den ned og se etter i filen
        t0 = time.time()
        with pg.expect_download(timeout=120000) as nedlasting:
            pg.click("#lastPdf")
        d = nedlasting.value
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
            bredde, høyde = float(m.group(3)), float(m.group(4))
            mm = (bredde / PUNKT_PER_MM, høyde / PUNKT_PER_MM)
            print(f"sidestørrelse:      {bredde:.0f} x {høyde:.0f} pt = {mm[0]:.0f} x {mm[1]:.0f} mm")
            if abs(mm[0] - 500) > 1 or abs(mm[1] - 700) > 1:
                avvik.append(f"feil sidestørrelse: {mm[0]:.0f} x {mm[1]:.0f} mm")
        else:
            avvik.append("fant ingen MediaBox i PDF-en")
        # jsPDF lister alltid de 14 standardskriftene i katalogen sin, brukt
        # eller ei. Det som teller er hvilke som faktisk er BYGD INN, og det
        # svarer pdffonts på.
        ut = subprocess.run(["pdffonts", str(pdf)], capture_output=True, text=True)
        innebygd = [l.split() for l in ut.stdout.splitlines()[2:] if l.strip()]
        innebygd = [l for l in innebygd if "yes" in l]
        print("innebygde skrifter:", {" ".join(l[:2]) for l in innebygd} or "ingen")
        if not any("Open" in " ".join(l) for l in innebygd):
            avvik.append("Open Sans er ikke bygd inn i PDF-en")

        # Sandkassen slipper ikke gjennom til Googles skriftserver. Den ene
        # feilen er ventet; alt annet er ekte.
        ekte = [f for f in feil if "ERR_TUNNEL_CONNECTION_FAILED" not in f
                and "fonts.googleapis" not in f]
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
