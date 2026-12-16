"""Steg 4: ekte kjøretid på veinettet, fra OSRM.

Henter kjøretid fra hvert regionsenter til hver kommune i landet. To ting
bruker den: avgrensningen kan settes på tid i stedet for pendling, og merkene
i kanten av plakaten kan skrive ekte minutter.

Hvorfor dette ikke ble modellert: SSBs egen «Oslo og omegn» har sju reisetider
trykt i kanten, og de er togtider — én per banestrekning ut fra Oslo S. Det
finnes altså ingen fasit for kjøretid i det hele tatt, og en kjøretidsmodell
bygd uten målepunkter er et tall uten dekning.

Tjenesten spørres med table-kallet, som gir én kilde mot mange mål i ett kall.
Noen titalls kall i alt, ikke 3 570. Demotjenesten er en delt ressurs.

Verten må være åpnet i nettverksinnstillingene på claude.ai. Er den ikke det,
sier steget fra og endrer ingenting.
"""
import json
import pickle
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from pyproj import Transformer

HER = Path(__file__).resolve().parent
UT = HER / "work" / "reisetid.json"
VERT = "https://router.project-osrm.org"
BOLK = 90              # mål per kall; url-en har en lengdegrense
PAUSE = 1.0            # sekunder mellom kall


def tabell(kilde, mål):
    """Kjøretid i minutter fra ett punkt til mange. Punkter er (lon, lat)."""
    ut = []
    for i in range(0, len(mål), BOLK):
        bit = mål[i:i + BOLK]
        koord = ";".join(f"{x:.5f},{y:.5f}" for x, y in [kilde, *bit])
        url = f"{VERT}/table/v1/driving/{koord}?sources=0&annotations=duration"
        with urllib.request.urlopen(url, timeout=60) as r:
            d = json.load(r)
        if d.get("code") != "Ok":
            raise RuntimeError(f"OSRM svarte {d.get('code')}: {d.get('message')}")
        ut += [None if v is None else v / 60 for v in d["durations"][0][1:]]
        time.sleep(PAUSE)
    return ut


def main():
    avst = pickle.load(open(HER / "work" / "avstand.pkl", "rb"))
    sentrum, sentre = avst["sentrum"], avst["sentre"]
    tilWgs = Transformer.from_crs("EPSG:25833", "EPSG:4326", always_xy=True)
    punkt = {k: tilWgs.transform(v[0], v[1]) for k, v in sentrum.items()}
    koder = sorted(punkt)

    try:
        tabell(punkt["0301"], [punkt["3201"]])
    except (urllib.error.URLError, OSError) as e:
        print(f"Når ikke {VERT}: {e}\n\n"
              f"Verten må åpnes i nettverksinnstillingene på claude.ai\n"
              f"(Settings → Capabilities). Ingenting er endret.")
        return 1

    ut = {}
    for senter, navn in sentre.items():
        t0 = time.time()
        tider = tabell(punkt[senter], [punkt[k] for k in koder])
        ut[senter] = {k: (None if v is None else round(v, 1)) for k, v in zip(koder, tider)}
        mangler = sum(1 for v in tider if v is None)
        print(f"  {navn:14} {len(koder)} kommuner på {time.time()-t0:4.0f} s"
              f"{f', {mangler} uten rute' if mangler else ''}", flush=True)

    UT.write_text(json.dumps({
        "_om": "Kjøretid i minutter fra regionsenteret til hver kommune, mellom "
               "befolkningstyngdepunktene. Kilde: OSRM på OpenStreetMap-data.",
        "hentet": time.strftime("%Y-%m-%d"),
        "tider": ut,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print("skrev work/reisetid.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
