"""Røyktest av de nye geometristegene på noen få kommuner, før full kjøring."""
import importlib.util, sys, time
from pathlib import Path

import shapely

spec = importlib.util.spec_from_file_location("g1", Path(__file__).parent / "01_geo.py")
g1 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g1)

PRØVE = ["0301", "3909", "1806", "5607", "3207", "1875", "5006"]

t = time.time()
land = g1.land_outlines()
sea = g1.sea_outlines()
print(f"leste {len(land)} land / {len(sea)} sjø på {time.time()-t:.0f}s")

land = {k: v for k, v in land.items() if k in PRØVE}
nb = g1.neighbours(sea, land)

t = time.time()
ng = g1.nabogrenser(sea, land, nb)
print(f"nabogrenser: {time.time()-t:.1f}s")
t = time.time()
sj = g1.sjo(sea, land)
print(f"sjø: {time.time()-t:.1f}s  (~{(time.time()-t)/len(land)*357/60:.1f} min for alle)")

for k in PRØVE:
    if k not in land:
        continue
    rect, s = g1.utsnitt(land[k])
    g, v = ng.get(k), sj.get(k)
    print(f"{k}  naboer={len(nb[k]):2d}  s={s*1000:.2f} mm/km  "
          f"grenser={0 if g is None else round(g.length/1000):4d} km  "
          f"sjø={0 if v is None else round(v.area/1e6):6d} km²  "
          f"utsnitt={round(rect.bounds[2]-rect.bounds[0])/1000:.0f}x{round(rect.bounds[3]-rect.bounds[1])/1000:.0f} km")
