// Tetthetsflate: fra SSBs 250-metersruter til myke, organiske bånd.
//
// Rutene legges ut på et finere raster (standard 100 m), glattes, og regnes om
// til bosatte per km². Konturene trekkes med marching squares (d3-contour).
// Dette gir ikke mer informasjon enn 250-metersdataene har — det finere
// rasteret og glattingen er en tegnemåte, ikke en oppløsning.

import { contours } from "./vendor/d3-contour.mjs";
import { blur2 } from "./blur.js";

export const TERSKLER = [15, 60, 250, 1000, 4000, 12000]; // bosatte per km²

export function tetthetsflate(ruter, bbox, opts = {}) {
  const celle = opts.celle ?? 100;      // rasteroppløsning i meter
  const sigma = opts.sigma ?? 320;      // glattingsradius i meter
  const rute = opts.rutestorrelse ?? 250;
  const marg = opts.marg ?? Math.ceil(sigma * 3 / celle) * celle;
  const terskler = opts.terskler ?? TERSKLER;

  const x0 = bbox[0] - marg, y0 = bbox[1] - marg;
  const w = Math.ceil((bbox[2] - bbox[0] + 2 * marg) / celle);
  const h = Math.ceil((bbox[3] - bbox[1] + 2 * marg) / celle);
  if (w < 2 || h < 2 || !ruter.length) return { bånd: [], maks: 0, celle, x0, y0, w, h, terskler: [], verdi: () => 0 };

  // Hver 250-metersrute fordeles jevnt over rasterfeltene den dekker,
  // slik at summen av bosatte holdes.
  const felt = new Float32Array(w * h);
  const n = Math.max(1, Math.round(rute / celle));
  for (const [rx, ry, pop] of ruter) {
    if (!pop) continue;
    const andel = pop / (n * n);
    const ix = Math.round((rx - x0) / celle);
    const iy = Math.round((ry - y0) / celle);
    for (let dy = 0; dy < n; dy++) {
      const yy = iy + dy;
      if (yy < 0 || yy >= h) continue;
      const rad = yy * w;
      for (let dx = 0; dx < n; dx++) {
        const xx = ix + dx;
        if (xx < 0 || xx >= w) continue;
        felt[rad + xx] += andel;
      }
    }
  }

  blur2(felt, w, h, sigma / celle);

  // Bosatte per rasterfelt → bosatte per km²
  const perKm2 = 1e6 / (celle * celle);
  let maks = 0;
  for (let i = 0; i < felt.length; i++) {
    felt[i] *= perKm2;
    if (felt[i] > maks) maks = felt[i];
  }

  const brukte = terskler.filter(t => t < maks);
  const geo = contours().size([w, h]).thresholds(brukte)(felt);

  const bånd = geo.map((g, i) => ({
    terskel: brukte[i],
    nivå: i,
    ringer: g.coordinates.flatMap(poly =>
      poly.map(ring => ring.map(([cx, cy]) => [x0 + cx * celle, y0 + cy * celle]))),
  })).filter(b => b.ringer.length);

  // Lar plakaten slå opp tettheten i et punkt, så tekst kan få riktig kontrast
  const verdi = (x, y) => {
    const ix = Math.round((x - x0) / celle), iy = Math.round((y - y0) / celle);
    return (ix < 0 || iy < 0 || ix >= w || iy >= h) ? 0 : felt[iy * w + ix];
  };
  return { bånd, maks, celle, x0, y0, w, h, terskler: brukte, verdi };
}

// Forenkler en ring (Douglas–Peucker) slik at SVG-en ikke bærer punkter
// som er under en tiendedels millimeter på papiret.
export function forenkleRing(ring, tol) {
  if (ring.length < 4) return ring;
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    const [ax, ay] = ring[a], [bx, by] = ring[b];
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    let best = -1, bestD = t2;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = ring[i];
      let d;
      if (len === 0) {
        d = (px - ax) ** 2 + (py - ay) ** 2;
      } else {
        let u = ((px - ax) * dx + (py - ay) * dy) / len;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        d = (px - ax - u * dx) ** 2 + (py - ay - u * dy) ** 2;
      }
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  const ut = [];
  for (let i = 0; i < ring.length; i++) if (keep[i]) ut.push(ring[i]);
  return ut.length >= 4 ? ut : ring;
}
