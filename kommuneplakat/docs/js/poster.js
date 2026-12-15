// Bygger kommuneplakaten som én SVG i millimeter, 500 × 700 mm (50 × 70 cm).
//
// Kommuneformene er svært ulike — Oslo er kompakt, Larvik er 27 × 60 km, Nesseby
// er 43 × 66 km — så smågrafene kan ikke ha faste plasser. Kartet tegnes først,
// og hver graf settes i det hjørnet der det er minst folk og minst land under.
//
// Alt som tegnes her skal overleve omformingen til PDF. Derfor ingen paint-order,
// ingen masker og ingen filtre: glorier er to tekstelementer, og klipping er én
// enkel clipPath.

import { tetthetsflate, forenkleRing, TERSKLER } from "./density.js";
import {
  pyramide, folketall, delomrader, tetthetsforklaring,
  F, T, HODE_H, tall, palett, STANDARDPALETT,
} from "./charts.js";
import { logo, LOGO_BREDDE, LOGO_HOYDE } from "./logo.js";

export const ARK = { b: 500, h: 700, marg: 30 };
const FOT = 34;       // plass til kildelinjene og logoen nederst
const GAP = 11;       // luft mellom grafer i samme hjørne
const PAD = 6;        // hvit bunn rundt hver graf, så den leses mot kartet
const r1 = v => Math.round(v * 10) / 10;
const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const SKRIFT = "'Open Sans','Segoe UI',system-ui,-apple-system,sans-serif";

// Grove tegnbredder i andel av skriftstørrelsen. Nok til å reservere plass.
const BRED = { normal: 0.54, fet: 0.58, caps: 0.70 };
const bredde = (s, str, k = BRED.normal) => String(s).length * str * k;

function ringTilSti(ring, pt) {
  if (ring.length < 2) return "";
  let d = `M${r1(pt(ring[0])[0])} ${r1(pt(ring[0])[1])}`;
  for (let i = 1; i < ring.length; i++) {
    const p = pt(ring[i]);
    d += `L${r1(p[0])} ${r1(p[1])}`;
  }
  return d + "Z";
}

function linjeTilSti(linje, pt) {
  if (linje.length < 2) return "";
  let d = `M${r1(pt(linje[0])[0])} ${r1(pt(linje[0])[1])}`;
  for (let i = 1; i < linje.length; i++) {
    const p = pt(linje[i]);
    d += `L${r1(p[0])} ${r1(p[1])}`;
  }
  return d;
}

/**
 * Tekst med glorie, skrevet som to elementer i stedet for paint-order.
 * paint-order støttes ikke av alle PDF-omformere og en del trykkeri-RIP-er;
 * to elementer gir samme bilde overalt.
 */
function medGlorie(attr, innhold, tekstfarge, gloriefarge, tykkelse) {
  return `<text ${attr} fill="none" stroke="${gloriefarge}" stroke-width="${tykkelse}" ` +
    `stroke-linejoin="round">${innhold}</text>` +
    `<text ${attr} fill="${tekstfarge}">${innhold}</text>`;
}

/**
 * Rasteriserer kartet til et belegningsgitter, så grafene kan styre unna.
 * Skrevet i ren JS (scanline, partallsregel) i stedet for canvas, slik at den
 * gir nøyaktig samme svar i nettleseren og i byggetestene.
 */
function fyll(vekt, w, h, celle, ringer, pt, styrke) {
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
  fyll(vekt, w, h, celle, ringer, pt, 0.3);                       // land teller litt
  for (const b of bandRinger) fyll(vekt, w, h, celle, b, pt, 1);  // folk teller mye
  return { vekt, w, h, celle };
}

function dekning(bel, x, y, bw, bh) {
  const { vekt, w, h, celle } = bel;
  const gx0 = Math.max(0, Math.floor(x / celle)), gy0 = Math.max(0, Math.floor(y / celle));
  const gx1 = Math.min(w - 1, Math.ceil((x + bw) / celle)), gy1 = Math.min(h - 1, Math.ceil((y + bh) / celle));
  let sum = 0;
  for (let gy = gy0; gy <= gy1; gy++) {
    const rad = gy * w;
    for (let gx = gx0; gx <= gx1; gx++) sum += vekt[rad + gx];
  }
  return sum;
}

/**
 * Plasserer grafene i hjørnene, stablet mot margen.
 *
 * Forrige utgave lette fritt over hele arket etter den plassen som dekket
 * minst kart. Den fant gode plasser, men ulike for hver graf, så plakaten så
 * tilfeldig ut. Her får hvert hjørne i stedet en stabel: alt flukter med
 * margen, og valget står bare om hvilket hjørne og hvilken plass i stabelen.
 * Da ser plassen valgt ut, ikke funnet.
 */
function plasser(bel, ønsket, tittelBoks) {
  // Boksene rykkes inn med PAD, slik at den hvite bunnen — ikke selve
  // grafflaten — flukter med margen.
  const m = ARK.marg + PAD, bunn = ARK.h - ARK.marg - FOT - PAD;
  const hjørner = [
    { id: "nv", x: m, y: m, dx: 1, dy: 1, h: 0 },
    { id: "nø", x: ARK.b - m, y: m, dx: -1, dy: 1, h: 0 },
    { id: "sv", x: m, y: bunn, dx: 1, dy: -1, h: 0 },
    { id: "sø", x: ARK.b - m, y: bunn, dx: -1, dy: -1, h: 0 },
  ];
  // Tittelen eier det øvre høyre hjørnet
  hjørner.find(h => h.id === "nø").h = tittelBoks.h + GAP;

  const bokser = {};
  const tatt = [tittelBoks];
  for (const [navn, boks] of ønsket) {
    // Tegnforklaringen hører til kartet og får fast plass rett under tittelen.
    // Da ligger den likt på alle 357 plakatene i stedet for å flyte dit det
    // tilfeldigvis er ledig, og leseren vet hvor den skal se.
    if (navn === "forklaring") {
      const hj = hjørner.find(h => h.id === "nø");
      const x = ARK.b - m - boks.w, y = hj.y + hj.h;
      if (y + boks.h <= bunn + 0.5) {
        bokser[navn] = { ...boks, x, y, hjørne: "nø" };
        tatt.push(bokser[navn]);
        hj.h += boks.h + GAP;
        continue;
      }
    }
    let best = null;
    for (const hj of hjørner) {
      const x = hj.dx > 0 ? hj.x : hj.x - boks.w;
      const y = hj.dy > 0 ? hj.y + hj.h : hj.y - hj.h - boks.h;
      if (x < m - 0.5 || x + boks.w > ARK.b - m + 0.5) continue;
      if (y < m - 0.5 || y + boks.h > bunn + 0.5) continue;
      if (tatt.some(t => x < t.x + t.w + GAP && x + boks.w + GAP > t.x &&
        y < t.y + t.h + GAP && y + boks.h + GAP > t.y)) continue;
      // Påslag for et hjørne som alt er i bruk. Det må være i samme
      // størrelsesorden som belegningen, ellers vinner ett tomt hjørne alt og
      // plakaten blir skjev. 160 svarer omtrent til en graf som ligger over
      // en tredel land.
      const skår = dekning(bel, x, y, boks.w, boks.h) + (hj.h > 0 ? 160 : 0);
      if (!best || skår < best.skår) best = { x, y, skår, hj };
    }
    if (!best) continue;
    bokser[navn] = { ...boks, x: best.x, y: best.y, hjørne: best.hj.id };
    tatt.push(bokser[navn]);
    best.hj.h += boks.h + GAP;
  }
  return bokser;
}

export function byggPlakat(d, valg = {}) {
  const visDelomrader = valg.delomrader ?? true;
  const visNaboer = valg.naboer ?? true;
  const visSjo = valg.sjo ?? true;
  const P = palett(valg.palett ?? STANDARDPALETT);

  // --- Tetthetsflate i kommunens egne meterkoordinater
  const flate = tetthetsflate(d.rutenett, d.bbox, {
    rutestorrelse: d.rutestorrelse, celle: valg.celle ?? 100,
    sigma: valg.sigma ?? 320, terskler: valg.terskler ?? TERSKLER,
  });

  // --- Tittelblokka, målt før kartet, fordi den tar plass fra det
  const folke = d.folketall.verdier.at(-1);
  const folkeStr = 27;
  const navnStr = Math.max(18, Math.min(52, 340 / (Math.max(d.navn.length, 5) * BRED.fet)));
  const tittelB = Math.min(ARK.b - 2 * ARK.marg - 60,
    Math.max(bredde(d.navn, navnStr, BRED.fet), bredde(tall(folke), folkeStr, BRED.fet), 96) + 6);
  const visFylke = d.fylke && d.fylke !== d.navn;      // Oslo er sitt eget fylke
  const tittelH = navnStr * 0.78 + (visFylke ? 17 : 4) + folkeStr + 9 + 13 + 11;

  // --- Kartets plass og målestokk
  const omr = { x: ARK.marg, y: ARK.marg, b: ARK.b - 2 * ARK.marg, h: ARK.h - 2 * ARK.marg - FOT };
  const [, , bw, bh] = d.bbox;
  const navnePlass = visNaboer ? 26 : 6;            // luft til nabonavn rundt
  const s = Math.min((omr.b - navnePlass * 2) / bw, (omr.h - 26 - navnePlass * 2) / bh);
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
  const tittelBoks = { x: ARK.b - ARK.marg - tittelB, y: ARK.marg - 6, w: tittelB, h: tittelH };
  const harDel = visDelomrader && (d.delomrader || []).filter(x => x.bosatte > 0).length >= 3;
  const bokser = plasser(bel, [
    ["pyramide", { w: 178, h: 132 }],
    ["folketall", { w: 172, h: 104 }],
    ...(harDel ? [["delomrader", { w: 164, h: 100 }]] : []),
    ["forklaring", { w: 150, h: 26 }],
  ], tittelBoks);

  // --- SVG
  const id = `kp${d.knr}`;
  let ut = `<svg xmlns="http://www.w3.org/2000/svg" width="${ARK.b}mm" height="${ARK.h}mm" viewBox="0 0 ${ARK.b} ${ARK.h}" font-family="${SKRIFT}">`;
  ut += `<title>${esc(d.navn)} — befolkning på rutenett</title>`;
  ut += `<defs><clipPath id="${id}c">${d.omriss.map(r => `<path d="${ringTilSti(r, pt)}"/>`).join("")}</clipPath>`;
  ut += `<clipPath id="${id}a"><rect x="0" y="0" width="${ARK.b}" height="${ARK.h}"/></clipPath></defs>`;
  ut += `<rect width="${ARK.b}" height="${ARK.h}" fill="#ffffff"/>`;

  // Sjø under alt annet. Regnet som Kartverkets kommuneflater minus det
  // kystklippede landet, så Sverige, Finland og Russland forblir hvitt.
  if (visSjo && d.sjo?.length) {
    ut += `<g clip-path="url(#${id}a)">`;
    ut += `<path d="${d.sjo.map(r => ringTilSti(r, pt)).join(" ")}" fill="${F.sjo}" fill-rule="evenodd"/>`;
    ut += `</g>`;
  }

  // Grensene mellom nabokommunene: korte streker som deler omlandet i én
  // sektor per nabo, så hvert nabonavn hører til et sted.
  if (visNaboer && d.nabogrenser?.length) {
    ut += `<g clip-path="url(#${id}a)" fill="none" stroke="${F.ink2}" stroke-width="0.7" ` +
      `stroke-linecap="round" opacity="0.75">`;
    for (const l of d.nabogrenser) ut += `<path d="${linjeTilSti(l, pt)}"/>`;
    ut += `</g>`;
  }

  // Kart: tetthetsbånd klippet til kommunen, så omriss over
  ut += `<g clip-path="url(#${id}c)">`;
  ut += `<path d="${omrissSti}" fill="${F.land}" fill-rule="evenodd"/>`;
  for (const b of bandSti) {
    ut += `<path d="${b.sti}" fill="${P.skala[Math.min(b.nivå, P.skala.length - 1)]}" fill-rule="evenodd"/>`;
  }
  if (visDelomrader && d.delomrader?.length) {
    for (const o of d.delomrader) {
      ut += `<path d="${o.ring.map(r => ringTilSti(r, pt)).join(" ")}" fill="none" stroke="#ffffff" stroke-width="0.6" opacity="0.6" fill-rule="evenodd"/>`;
    }
  }
  ut += `</g>`;
  ut += `<path d="${omrissSti}" fill="none" stroke="${F.ink}" stroke-width="1.3" stroke-linejoin="round" fill-rule="evenodd"/>`;

  // Grafpanelene tegnes sist og legger seg over alt annet. Begge navnelagene
  // må derfor styre unna hele panelet, ikke bare selve grafflaten.
  // Tittelblokka er med: den har ingen hvit bunn, men den er tekst over kartet,
  // og et nabonavn under den blir uleselig. «Frosta» havnet under «Trondheim».
  const paneler = [
    ...Object.values(bokser).map(b => ({
      x: b.x - PAD, y: b.y - PAD, w: b.w + 2 * PAD, h: b.h + 2 * PAD,
    })),
    { x: tittelBoks.x - 4, y: tittelBoks.y, w: tittelBoks.w + 4, h: tittelBoks.h },
  ];
  const dekkes = (x, y, w, h) => paneler.some(t =>
    x < t.x + t.w && x + w > t.x && y < t.y + t.h && y + h > t.y);

  // Delområdenavn inne i kommunen. Boksene tas vare på, så nabonavnene
  // utenfor grensa kan styre unna dem — de to møtes nær grensa.
  const delBokser = [];
  const droppet = { naboer: 0, delomrader: 0, innover: 0 };
  if (visDelomrader) {
    const satt = [];
    for (const o of (d.delomrader || [])) {
      const [x, y] = pt([o.x, o.y]);
      const b = bredde(o.navn, T.delomradeKart) + 3;
      if (dekkes(x - b / 2, y - T.delomradeKart * 0.8, b, T.delomradeKart * 1.1) ||
        satt.some(t => Math.abs(t.x - x) < (t.b + b) / 2 && Math.abs(t.y - y) < T.delomradeKart * 1.6)) {
        droppet.delomrader++; continue;
      }
      satt.push({ x, y, b });
      delBokser.push({ x: x - b / 2, y: y - T.delomradeKart * 0.78, w: b, h: T.delomradeKart * 1.1 });
      // Mørkt bånd under navnet krever lys tekst, ellers forsvinner det.
      // Hvor grensen går avhenger av paletten: se lysFra i charts.js.
      const mørkt = P.lysFra < flate.terskler.length &&
        flate.verdi(o.x, o.y) >= flate.terskler[P.lysFra];
      const attr = `x="${r1(x)}" y="${r1(y)}" font-size="${T.delomradeKart}" font-weight="600" text-anchor="middle"`;
      ut += medGlorie(attr, esc(o.navn), mørkt ? "#ffffff" : F.ink,
        mørkt ? P.halo : "#ffffff", 2.2);
    }
  }

  // Nabokommuner utenfor grensa. Annet fylke merkes med strek og fylkesnavn,
  // ikke med farge alene.
  if (visNaboer) {
    const satt = [...delBokser.map(b => ({ x: b.x, y: b.y, b: b.w, h: b.h }))];
    // Midten av kommunen, til å klippe ankerpunkt som faller utenfor arket
    const [mx, my] = pt([bw / 2, bh / 2]);
    const trygg = { x0: ARK.marg + 4, y0: ARK.marg + 4, x1: ARK.b - ARK.marg - 4, y1: ARK.h - ARK.marg - FOT - 4 };

    for (const n of (d.naboer || [])) {
      let [bx, by] = pt([n.x, n.y]);
      let klippet = false;
      // En maritim nabo kan ha fellesgrense langt utenfor utsnittet — Kvitsøy
      // er et par kilometer bredt og har naboer tjue kilometer unna. Da flyttes
      // ankeret inn til kanten langs linja fra kommunens midtpunkt, så navnet
      // står ved kanten og peker fortsatt i riktig retning.
      if (bx < trygg.x0 || bx > trygg.x1 || by < trygg.y0 || by > trygg.y1) {
        const dx = bx - mx, dy = by - my;
        let t = 1;
        if (dx > 0) t = Math.min(t, (trygg.x1 - mx) / dx);
        if (dx < 0) t = Math.min(t, (trygg.x0 - mx) / dx);
        if (dy > 0) t = Math.min(t, (trygg.y1 - my) / dy);
        if (dy < 0) t = Math.min(t, (trygg.y0 - my) / dy);
        if (t > 0 && t < 1) { bx = mx + dx * t; by = my + dy * t; klippet = true; }
      }
      const anker = n.ux > 0.3 ? "start" : n.ux < -0.3 ? "end" : "middle";
      // Kandidatene går både utover fra grensa og sidelengs langs den. Bare
      // utover er for lite: et grafpanel kan dekke hele sektoren til en nabo,
      // og da falt navnet bort — Larvik mistet fire av åtte på den måten.
      // Et navn som er flyttet litt langs grensa peker fortsatt på riktig nabo.
      //
      // Kandidatene prøves i rekkefølge: først rett utover fra grensa, så
      // sidelengs langs den, så innover, og til slutt i litt mindre skrift.
      // Bare utover er for lite — et grafpanel kan dekke hele sektoren til én
      // nabo, og da falt navnet bort; Larvik mistet fire av åtte slik. Et navn
      // flyttet litt langs grensa peker fortsatt på riktig nabo, og et navn
      // innenfor grensa er bedre enn ikke noe navn.
      const [sx, sy] = [-n.uy, -n.ux];        // på tvers av utoverretningen
      // Et klippet anker ligger alt ved kanten; da må navnet innover, ikke ut.
      const UT = klippet ? [] : [11, 17, 24, 31, 40];
      const INN = klippet ? [-7, -14, -22, -32] : [-9, -16, -24];
      // Rekkefølgen er et verdivalg: et nabonavn INNENFOR grensa kan leses som
      // et sted i kommunen, så full skrift utenfor går foran, deretter mindre
      // skrift utenfor, og først da innover. Mindre skrift er en mindre løgn
      // enn feil side av grensa.
      let plassert = null;
      for (const [str, avstander] of [
        [T.nabo, UT], [T.nabo * 0.82, UT], [T.nabo, INN], [T.nabo * 0.82, INN],
      ]) {
        const b = bredde(n.navn, str) + 2;
        const h0 = str * 0.72;
        const fylkeStr = str === T.nabo ? T.naboFylke : T.naboFylke * 0.82;
        const hoyde = n.annetFylke ? h0 + fylkeStr * 2 : h0;
        for (const av of avstander) {
          const innover = av < 0;
          const ank = innover
            ? (anker === "start" ? "end" : anker === "end" ? "start" : "middle")
            : anker;
          for (const side of [0, 10, -10, 20, -20, 32, -32]) {
            const x = bx + n.ux * av + sx * side, y = by - n.uy * av - sy * side;
            const vx = ank === "end" ? x - b : ank === "middle" ? x - b / 2 : x;
            if (vx < ARK.marg - 6 || vx + b > ARK.b - ARK.marg + 6) continue;
            if (y - h0 < ARK.marg + 2 || y + hoyde > ARK.h - ARK.marg - FOT - 2) continue;
            if (dekkes(vx, y - h0, b, hoyde + h0)) continue;
            if (satt.some(t => vx < t.x + t.b + 2 && vx + b > t.x - 2 && y - h0 < t.y + t.h + 2 && y + hoyde > t.y - 2)) continue;
            plassert = { x, y, vx, anker: ank, str, fylkeStr, b, h0, hoyde, innover };
            break;
          }
          if (plassert) break;
        }
        if (plassert) break;
      }
      if (!plassert) { droppet.naboer++; continue; }
      const { x, y, vx, anker: anker2, str, fylkeStr, b, h0, hoyde, innover } = plassert;
      if (innover) droppet.innover++;
      satt.push({ x: vx, y: y - h0, b, h: hoyde + h0 });
      const attr = `x="${r1(x)}" y="${r1(y)}" font-size="${r1(str)}" text-anchor="${anker2}"`;
      // Glorie uansett: navnene ligger over sjø og nabogrenser
      ut += medGlorie(attr, esc(n.navn), F.ink2, "#ffffff", innover ? 2.4 : 1.8);
      if (n.annetFylke) {
        const a2 = `x="${r1(x)}" y="${r1(y + fylkeStr * 1.35)}" font-size="${r1(fylkeStr)}" text-anchor="${anker2}" letter-spacing="0.4"`;
        ut += medGlorie(a2, esc(n.fylke.toUpperCase()), F.ink2, "#ffffff", 1.8);
        ut += `<path d="M${r1(vx)} ${r1(y + fylkeStr * 2.1)}h${r1(b)}" stroke="${F.ink2}" stroke-width="0.7" stroke-dasharray="1.8 1.4"/>`;
      }
    }
  }

  // --- Tittelblokk øverst til høyre, med folketallet som eget trinn
  const tx = ARK.b - ARK.marg;
  let ty = ARK.marg + navnStr * 0.78;
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="${r1(navnStr)}" font-weight="700" text-anchor="end" fill="${F.ink}" letter-spacing="-0.6">${esc(d.navn)}</text>`;
  if (visFylke) {
    ty += 15;
    ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="11.5" text-anchor="end" fill="${F.ink2}" letter-spacing="3.2">${esc(d.fylke.toUpperCase())}</text>`;
  }
  ty += folkeStr + 4;
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="${folkeStr}" font-weight="700" text-anchor="end" fill="${P.primar}">${tall(folke)}</text>`;
  ty += 8.5;
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="6" text-anchor="end" fill="${F.ink2}" letter-spacing="1.7">BOSATTE 1. JANUAR ${d.folketall.aar.at(-1)}</text>`;
  ty += 13;
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="9" text-anchor="end" fill="${F.ink2}">${esc(d.senter.tekst)}</text>`;
  ty += 11;
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="9" text-anchor="end" fill="${F.ink2}">${tall(d.areal)} km²</text>`;

  // --- Grafene
  //
  // Hver graf får en hvit bunn. Diagramstandarden vil normalt ha bort
  // bakgrunnsfyll, men her ligger grafene oppå et kart med sjø og
  // tetthetsflater, og uten bunn leses stolpene mot hva som helst. Bunnen er
  // lesbarhet, ikke pynt: ingen ramme, ingen skygge, bare hvitt.
  const g = (navn, innhold) => {
    const b = bokser[navn];
    if (!b || !innhold) return "";
    return `<rect x="${r1(b.x - PAD)}" y="${r1(b.y - PAD)}" ` +
      `width="${r1(b.w + 2 * PAD)}" height="${r1(b.h + 2 * PAD)}" fill="#ffffff"/>` +
      `<g transform="translate(${r1(b.x)},${r1(b.y + HODE_H)})">${innhold}</g>`;
  };
  ut += g("pyramide", bokser.pyramide && pyramide({ ...d, aarPyramide: valg.aarPyramide ?? 2026 }, bokser.pyramide, P));
  ut += g("folketall", bokser.folketall && folketall(d, bokser.folketall, P));
  if (harDel) ut += g("delomrader", bokser.delomrader && delomrader(d, bokser.delomrader, P));
  ut += g("forklaring", bokser.forklaring && tetthetsforklaring(flate.terskler, bokser.forklaring, P));

  // --- Kildelinjer og SSBs logo
  const fot = ARK.h - ARK.marg + 12;
  const kilder = [
    "Kart: bosatte på SSBs rutenett 250 m, 1. januar 2025 (NLOD).",
    "Alder og kjønn: SSB, tabell 07459. Sist oppdatert 25.02.2026.",
    "Folketall: SSB, tabell 06913, sammenslåtte tidsserier for kommuneinndelingen 2024. Sist oppdatert 15.04.2026.",
    "Grenser og sjø: Kartverket, kommuneinndelingen 2024. Delområder: SSB, Klass 1. Fargeskala: ColorBrewer.",
  ];
  kilder.forEach((k, i) => {
    ut += `<text x="${ARK.marg}" y="${r1(fot - (kilder.length - 1 - i) * T.kilde * 1.4)}" font-size="${T.kilde}" fill="${F.ink2}">${esc(k)}</text>`;
  });
  const logoH = 13;
  ut += logo(r1(ARK.b - ARK.marg - (LOGO_BREDDE / LOGO_HOYDE) * logoH), r1(fot - logoH + 1), logoH, F.ink);
  ut += `</svg>`;
  return { svg: ut, flate, bokser, droppet, palett: P };
}
