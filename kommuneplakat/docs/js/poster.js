// Bygger kommuneplakaten som én SVG i millimeter, 500 × 700 mm (50 × 70 cm).
//
// Kommuneformene er svært ulike — Oslo er kompakt, Larvik er 27 × 60 km, Nesseby
// er 43 × 66 km — så smågrafene kan ikke ha faste plasser. Kartet tegnes først,
// og hver graf settes der det er minst folk og minst land under.

import { tetthetsflate, forenkleRing, TERSKLER } from "./density.js";
import { pyramide, folketall, delomrader, tetthetsforklaring, F, tall } from "./charts.js";

export const ARK = { b: 500, h: 700, marg: 30 };
const FOT = 24;   // plass til kildelinjene nederst
const r1 = v => Math.round(v * 10) / 10;
const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const SKRIFT = "'Open Sans','Segoe UI',system-ui,-apple-system,sans-serif";

function ringTilSti(ring, pt) {
  if (ring.length < 2) return "";
  let d = `M${r1(pt(ring[0])[0])} ${r1(pt(ring[0])[1])}`;
  for (let i = 1; i < ring.length; i++) {
    const p = pt(ring[i]);
    d += `L${r1(p[0])} ${r1(p[1])}`;
  }
  return d + "Z";
}

/**
 * Rasteriserer kartet til et belegningsgitter, så grafene kan styre unna.
 * Skrevet i ren JS (scanline, partallsregel) i stedet for canvas, slik at den
 * gir nøyaktig samme svar i nettleseren og i byggetestene.
 */
function fyll(vekt, w, h, celle, ringer, pt, styrke) {
  // Kantene samles som segmenter i rastermål
  const seg = [];
  for (const ring of ringer) {
    if (ring.length < 2) continue;
    let prev = pt(ring[0]);
    for (let i = 1; i < ring.length; i++) {
      const cur = pt(ring[i]);
      if (prev[1] !== cur[1]) seg.push([prev[0] / celle, prev[1] / celle, cur[0] / celle, cur[1] / celle]);
      prev = cur;
    }
    const first = pt(ring[0]);
    if (prev[1] !== first[1]) seg.push([prev[0] / celle, prev[1] / celle, first[0] / celle, first[1] / celle]);
  }
  if (!seg.length) return;
  const kryss = [];
  for (let gy = 0; gy < h; gy++) {
    const y = gy + 0.5;
    kryss.length = 0;
    for (const [x1, y1, x2, y2] of seg) {
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        kryss.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    if (kryss.length < 2) continue;
    kryss.sort((a, b) => a - b);
    const rad = gy * w;
    for (let i = 0; i + 1 < kryss.length; i += 2) {
      const a = Math.max(0, Math.ceil(kryss[i] - 0.5));
      const b = Math.min(w - 1, Math.floor(kryss[i + 1] - 0.5));
      for (let x = a; x <= b; x++) vekt[rad + x] = Math.max(vekt[rad + x], styrke);
    }
  }
}

function belegning(ringer, bandRinger, pt, celle = 4) {
  const w = Math.ceil(ARK.b / celle), h = Math.ceil(ARK.h / celle);
  const vekt = new Float32Array(w * h);
  fyll(vekt, w, h, celle, ringer, pt, 0.3);                  // land teller litt
  for (const b of bandRinger) fyll(vekt, w, h, celle, b, pt, 1);  // folk teller mye
  return { vekt, w, h, celle };
}

/** Finner den plassen for en boks som dekker minst kart og ingen annen boks. */
function finnPlass(bel, boks, tatt, pad = 5) {
  const { vekt, w, h, celle } = bel;
  const bw = Math.ceil((boks.w + pad * 2) / celle), bh = Math.ceil((boks.h + pad * 2) / celle);
  let best = null;
  const x0 = Math.floor(ARK.marg / celle), y0 = Math.floor(ARK.marg / celle);
  const x1 = Math.floor((ARK.b - ARK.marg) / celle) - bw;
  const y1 = Math.floor((ARK.h - ARK.marg - FOT) / celle) - bh;
  for (let gy = y0; gy <= y1; gy++) {
    for (let gx = x0; gx <= x1; gx++) {
      const px = gx * celle + pad, py = gy * celle + pad;
      if (tatt.some(t => px < t.x + t.w + 8 && px + boks.w + 8 > t.x && py < t.y + t.h + 8 && py + boks.h + 8 > t.y)) continue;
      let sum = 0;
      for (let y = gy; y < gy + bh; y++) {
        const rad = y * w;
        for (let x = gx; x < gx + bw; x++) sum += vekt[rad + x];
      }
      // Svak dragning mot kanten, så grafene ikke lander midt på arket
      const kant = Math.min(px - ARK.marg, ARK.b - ARK.marg - (px + boks.w),
        py - ARK.marg, ARK.h - ARK.marg - FOT - (py + boks.h)) / 100;
      // ... og en lett avstøtning fra grafer som alt er satt, så de ikke klumper seg
      let nær = 0;
      for (const t of tatt) {
        const dx = Math.abs((px + boks.w / 2) - (t.x + t.w / 2));
        const dy = Math.abs((py + boks.h / 2) - (t.y + t.h / 2));
        nær += 1 / (1 + Math.hypot(dx, dy) / 90);
      }
      const skår = sum + kant * 2 + nær * 3;
      if (!best || skår < best.skår) best = { x: px, y: py, skår };
    }
  }
  return best;
}

export function byggPlakat(d, valg = {}) {
  const visDelomrader = valg.delomrader ?? true;
  const visNaboer = valg.naboer ?? true;

  // --- Tetthetsflate i kommunens egne meterkoordinater
  const flate = tetthetsflate(d.rutenett, d.bbox, {
    rutestorrelse: d.rutestorrelse, celle: valg.celle ?? 100,
    sigma: valg.sigma ?? 320, terskler: valg.terskler ?? TERSKLER,
  });

  // --- Kartets plass og målestokk
  // Bredden på navnet styrer både skriftstørrelsen og plassen som reserveres
  const MAKS_TITTEL = 330;
  const navnStr = Math.max(17, Math.min(46, MAKS_TITTEL / (Math.max(d.navn.length, 5) * 0.58)));
  const tittelB = Math.min(ARK.b - 2 * ARK.marg, d.navn.length * navnStr * 0.58 + 8);
  const tittelH = 78;
  const omr = { x: ARK.marg, y: ARK.marg, b: ARK.b - 2 * ARK.marg, h: ARK.h - 2 * ARK.marg - 34 };
  const [, , bw, bh] = d.bbox;
  const navnePlass = visNaboer ? 26 : 6;            // luft til nabonavn rundt
  const s = Math.min((omr.b - navnePlass * 2) / bw, (omr.h - tittelH * 0.25 - navnePlass * 2) / bh);
  const offX = omr.x + (omr.b - bw * s) / 2;
  const offY = omr.y + (omr.h - bh * s) / 2;
  // y vendes: kartkoordinater vokser oppover, SVG nedover
  const pt = ([x, y]) => [offX + x * s, offY + (bh - y) * s];

  const omrissSti = d.omriss.map(r => ringTilSti(r, pt)).join(" ");
  const tol = 0.25 / s;   // forenkle til under et kvart millimeter på papiret
  const bandSti = flate.bånd.map(b => ({
    nivå: b.nivå,
    terskel: b.terskel,
    sti: b.ringer.map(r => ringTilSti(forenkleRing(r, tol), pt)).join(" "),
    ringer: b.ringer,
  }));

  // --- Plassering av grafene
  const bel = belegning(d.omriss, bandSti.slice(-2).map(b => b.ringer), pt);
  const tatt = [{ x: ARK.b - ARK.marg - tittelB, y: ARK.marg - 6, w: tittelB, h: tittelH }];
  const bokser = {};
  const harDel = visDelomrader && (d.delomrader || []).filter(x => x.bosatte > 0).length >= 3;
  const ønsket = [
    ["pyramide", { w: 132, h: 96 }],
    ["folketall", { w: 132, h: 76 }],
    ...(harDel ? [["delomrader", { w: 124, h: 68 }]] : []),
    ["forklaring", { w: 96, h: 16 }],
  ];
  for (const [navn, boks] of ønsket) {
    const p = finnPlass(bel, boks, tatt);
    if (!p) continue;
    bokser[navn] = { ...boks, x: p.x, y: p.y };
    tatt.push(bokser[navn]);
  }

  // --- SVG
  const id = `kp${d.knr}`;
  let ut = `<svg xmlns="http://www.w3.org/2000/svg" width="${ARK.b}mm" height="${ARK.h}mm" viewBox="0 0 ${ARK.b} ${ARK.h}" font-family="${SKRIFT}">`;
  ut += `<title>${esc(d.navn)} — befolkning på rutenett</title>`;
  ut += `<defs><clipPath id="${id}c">${d.omriss.map(r => `<path d="${ringTilSti(r, pt)}"/>`).join("")}</clipPath></defs>`;
  ut += `<rect width="${ARK.b}" height="${ARK.h}" fill="#ffffff"/>`;

  // Kart: tetthetsbånd klippet til kommunen, så omriss over
  ut += `<g clip-path="url(#${id}c)">`;
  ut += `<path d="${omrissSti}" fill="#f4f7f5" fill-rule="evenodd"/>`;
  for (const b of bandSti) {
    ut += `<path d="${b.sti}" fill="${F.skala[Math.min(b.nivå, F.skala.length - 1)]}" fill-rule="evenodd"/>`;
  }
  if (visDelomrader && d.delomrader?.length) {
    for (const o of d.delomrader) {
      ut += `<path d="${o.ring.map(r => ringTilSti(r, pt)).join(" ")}" fill="none" stroke="#ffffff" stroke-width="0.5" opacity="0.55" fill-rule="evenodd"/>`;
    }
  }
  ut += `</g>`;
  ut += `<path d="${omrissSti}" fill="none" stroke="${F.ink}" stroke-width="1.1" stroke-linejoin="round" fill-rule="evenodd"/>`;

  // Delområdenavn inne i kommunen
  if (visDelomrader) {
    const satt = [];
    for (const o of (d.delomrader || [])) {
      const [x, y] = pt([o.x, o.y]);
      const bredde = o.navn.length * 1.55 + 2;
      if (satt.some(t => Math.abs(t.x - x) < (t.b + bredde) / 2 && Math.abs(t.y - y) < 7)) continue;
      satt.push({ x, y, b: bredde });
      // Mørkt bånd under navnet krever lys tekst, ellers forsvinner det
      const mørkt = flate.terskler.length > 3 && flate.verdi(o.x, o.y) >= flate.terskler[3];
      const tekst = mørkt ? "#ffffff" : F.ink, halo = mørkt ? "#075745" : "#ffffff";
      ut += `<text x="${r1(x)}" y="${r1(y)}" font-size="3.6" font-weight="600" text-anchor="middle" fill="${tekst}" stroke="${halo}" stroke-width="1.5" stroke-linejoin="round" paint-order="stroke">${esc(o.navn)}</text>`;
    }
  }

  // Nabokommuner utenfor grensa. Annet fylke merkes med strek og fylkesnavn,
  // ikke med farge alene.
  if (visNaboer) {
    const satt = [];
    const H = 4.2;
    for (const n of (d.naboer || [])) {
      const [bx, by] = pt([n.x, n.y]);
      const anker = n.ux > 0.3 ? "start" : n.ux < -0.3 ? "end" : "middle";
      const bredde = n.navn.length * 2.1 + 2;
      const hoyde = n.annetFylke ? H + 5.4 : H;
      let plassert = null;
      for (const av of [9, 14, 20, 26]) {
        const x = bx + n.ux * av, y = by - n.uy * av;
        // Boksen teksten faktisk dekker, gitt ankeret
        const vx = anker === "end" ? x - bredde : anker === "middle" ? x - bredde / 2 : x;
        if (vx < ARK.marg - 4 || vx + bredde > ARK.b - ARK.marg + 4) continue;
        if (y - H < ARK.marg + 2 || y + hoyde > ARK.h - ARK.marg - FOT - 2) continue;
        if (tatt.some(t => vx < t.x + t.w + 3 && vx + bredde > t.x - 3 && y - H < t.y + t.h + 3 && y + hoyde > t.y - 3)) continue;
        if (satt.some(t => vx < t.x + t.b + 2 && vx + bredde > t.x - 2 && y - H < t.y + t.h + 2 && y + hoyde > t.y - 2)) continue;
        plassert = { x, y, vx };
        break;
      }
      // Siste utvei: innenfor grensa, med hvit glorie så navnet holder seg lesbart
      let innover = false;
      if (!plassert) {
        const x = bx - n.ux * 7, y = by + n.uy * 7;
        const motsatt = anker === "start" ? "end" : anker === "end" ? "start" : "middle";
        const vx = motsatt === "end" ? x - bredde : motsatt === "middle" ? x - bredde / 2 : x;
        const greit = vx > ARK.marg - 4 && vx + bredde < ARK.b - ARK.marg + 4 &&
          y - H > ARK.marg + 2 && y + H < ARK.h - ARK.marg - FOT - 2 &&
          !tatt.some(t => vx < t.x + t.w + 3 && vx + bredde > t.x - 3 && y - H < t.y + t.h + 3 && y + H > t.y - 3) &&
          !satt.some(t => vx < t.x + t.b + 2 && vx + bredde > t.x - 2 && y - H < t.y + t.h + 2 && y + H > t.y - 2);
        if (greit) { plassert = { x, y, vx, anker: motsatt }; innover = true; }
      }
      if (!plassert) continue;
      const { x, y, vx } = plassert;
      const anker2 = plassert.anker || anker;
      satt.push({ x: vx, y: y - H, b: bredde, h: hoyde + H });
      const glorie = innover ? ` stroke="#ffffff" stroke-width="1.4" stroke-linejoin="round" paint-order="stroke"` : "";
      ut += `<text x="${r1(x)}" y="${r1(y)}" font-size="3.9" text-anchor="${anker2}" fill="${F.ink2}"${glorie}>${esc(n.navn)}</text>`;
      if (n.annetFylke) {
        ut += `<text x="${r1(x)}" y="${r1(y + 3.9)}" font-size="2.7" text-anchor="${anker2}" fill="${F.ink2}" letter-spacing="0.3">${esc(n.fylke.toUpperCase())}</text>`;
        ut += `<path d="M${r1(vx)} ${r1(y + 5.6)}h${r1(bredde)}" stroke="${F.ink2}" stroke-width="0.6" stroke-dasharray="1.6 1.2"/>`;
      }
    }
  }

  // Tittelblokk øverst til høyre
  const tx = ARK.b - ARK.marg;
  ut += `<text x="${r1(tx)}" y="${ARK.marg + navnStr * 0.78}" font-size="${r1(navnStr)}" font-weight="700" text-anchor="end" fill="${F.ink}" letter-spacing="-0.5">${esc(d.navn)}</text>`;
  let ty = ARK.marg + navnStr * 0.78;
  if (d.fylke && d.fylke !== d.navn) {   // Oslo er sitt eget fylke; ikke gjenta navnet
    ty += Math.max(9, navnStr * 0.30);
    ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="6.4" text-anchor="end" fill="${F.ink2}" letter-spacing="2.4">${esc(d.fylke.toUpperCase())}</text>`;
  }
  ty += 9;
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="5" text-anchor="end" fill="${F.ink2}">${esc(d.senter.tekst)}</text>`;
  ut += `<text x="${r1(tx)}" y="${r1(ty + 7.5)}" font-size="4.4" text-anchor="end" fill="${F.ink2}">${tall(d.folketall.verdier.at(-1))} bosatte · ${tall(d.areal)} km²</text>`;

  // Grafene
  const g = (navn, innhold) => {
    const b = bokser[navn];
    if (!b || !innhold) return "";
    return `<g transform="translate(${r1(b.x)},${r1(b.y + 9)})">${innhold}</g>`;
  };
  ut += g("pyramide", bokser.pyramide && pyramide({ ...d, aarPyramide: valg.aarPyramide ?? 2026 }, bokser.pyramide));
  ut += g("folketall", bokser.folketall && folketall(d, bokser.folketall));
  if (harDel) ut += g("delomrader", bokser.delomrader && delomrader(d, bokser.delomrader));
  ut += g("forklaring", bokser.forklaring && tetthetsforklaring(flate.terskler, bokser.forklaring));

  // Kildelinje
  const fot = ARK.h - ARK.marg + 8;
  const kilder = [
    "Kart: bosatte på SSBs rutenett 250 m, 1. januar 2025 (NLOD).",
    "Alder og kjønn: SSB, tabell 07459. Sist oppdatert 25.02.2026.",
    "Folketall: SSB, tabell 06913, sammenslåtte tidsserier for kommuneinndelingen 2024. Sist oppdatert 15.04.2026.",
    "Grenser: Kartverket, kommuneinndelingen 2024, klippet mot kystlinjen. Delområder: SSB, Klass 1.",
  ];
  kilder.forEach((k, i) => {
    ut += `<text x="${ARK.marg}" y="${r1(fot - (kilder.length - 1 - i) * 4.4)}" font-size="3.1" fill="${F.ink2}">${esc(k)}</text>`;
  });
  ut += `<text x="${r1(ARK.b - ARK.marg)}" y="${r1(fot)}" font-size="4" font-weight="700" text-anchor="end" fill="${F.ink}">Statistisk sentralbyrå</text>`;
  ut += `</svg>`;
  return { svg: ut, flate, bokser };
}
