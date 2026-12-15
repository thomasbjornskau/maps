import subprocess, time, sys
from playwright.sync_api import sync_playwright

srv = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "-d", "docs"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(2)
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
        print("tittel:", pg.title())
        print("svg i DOM:", pg.eval_on_selector_all("#plakat svg path", "e => e.length"), "paths")
        print("faktaboks:", pg.eval_on_selector("#fakta h2", "e => e.textContent"))
        print("tegnetid:", pg.eval_on_selector("#plakat", "e => e.dataset.ms"), "ms")
        pg.screenshot(path="build/app.png", full_page=False)
        # bytt kommune og slå av delområder
        pg.select_option("#kommune", "5001"); pg.wait_for_timeout(2500)
        pg.uncheck("#swDel"); pg.wait_for_timeout(2000)
        print("etter bytte:", pg.eval_on_selector("#fakta h2", "e => e.textContent"))
        pg.screenshot(path="build/app2.png")
        print("konsollfeil:", feil if feil else "ingen")
        b.close()
finally:
    srv.terminate()
