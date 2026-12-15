// Bygger kommuneplakaten som én SVG i millimeter, 500 × 700 mm (50 × 70 cm).
//
// Oppsettet er fast, ikke søkt fram. Grafene har sin egen flate og legger seg
// aldri oppå kartet: enten et bånd nederst — linje, pyramide, stolper, i den
// rekkefølgen — eller en kolonne til høyre. Hvilket av de to velges av kartet
// selv: begge prøves, og det som gir størst målestokk vinner. Da får en bred
// eller kvadratisk kommune båndet nederst, mens en avlang kommune som Larvik,
// 27 × 60 km, får kolonnen og et høyt, smalt kartfelt som passer formen.
//
// En tidligere utgave søkte etter ledig plass og la grafene i hjørnene. Den
// fant plasser, men ulike for hver kommune, og tegnforklaringen havnet stadig
// oppå kartet.
//
// Tittelen ligger derimot oppå kartet, øverst til venstre. Den er ren tekst og
// trenger ingen flate — men ligger den over et tett befolket område, legges det
// en hvit bunn under, avgjort av belegningsgitteret.
//
// Alt som tegnes her skal overleve omformingen til PDF. Derfor ingen paint-order,
// ingen masker og ingen filtre: glorier er to tekstelementer, og klipping er én
// enkel clipPath.

import { tetthetsflate, forenkleRing, TERSKLER } from "./density.js";
import {
  pyramide, folketall, omradegraf, tetthetsforklaring,
  F, T, HODE_H, tall, palett, STANDARDPALETT, forklaringBredde,
} from "./charts.js";
import { logo, LOGO_BREDDE, LOGO_HOYDE } from "./logo.js";

export const ARK = { b: 500, h: 700, marg: 30 };
const FOT = 34;       // plass til kildelinjene og logoen nederst
const GAP = 11;       // luft mellom grafpanelene
const PAD = 6;        // hvit bunn rundt hver graf, så den leses mot kartet
const LUFT = 12;      // mellom kartet og grafene
const BAND_H = 132;   // grafbåndet nederst
const KOL_B = 170;    // grafkolonnen til høyre
const NAVNEPLASS = 26;  // rom til nabonavn rundt kommunen
const r1 = v => Math.round(v * 10) / 10;

// Lagmarkører. De er SVG-kommentarer, så de endrer ingenting i tegningen, men
// lar animasjonen hente ut ett lag om gangen uten at tegnekoden finnes to
// steder. byggPlakat fjerner dem i den vanlige utgaven.
const LAG = navn => `<!--LAG:${navn}-->`;
const LAG_RE = /<!--LAG:([\w-]+)-->/g;

function splittLag(svg) {
  const hode = svg.slice(0, svg.search(LAG_RE));
  const lag = [];
  let m, forrige = null, fra = 0;
  LAG_RE.lastIndex = 0;
  while ((m = LAG_RE.exec(svg))) {
    if (forrige) lag.push({ navn: forrige, svg: svg.slice(fra, m.index) });
    forrige = m[1];
    fra = m.index + m[0].length;
  }
  if (forrige) lag.push({ navn: forrige, svg: svg.slice(fra, svg.lastIndexOf("</svg>")) });
  return { hode, lag };
}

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
/** Hvor mye av et felt som ligger over de tetteste båndene, 0–1. */
function morkAndel(bel, x, y, bw, bh) {
  const { vekt, w, h, celle } = bel;
  const gx0 = Math.max(0, Math.floor(x / celle)), gy0 = Math.max(0, Math.floor(y / celle));
  const gx1 = Math.min(w - 1, Math.ceil((x + bw) / celle)), gy1 = Math.min(h - 1, Math.ceil((y + bh) / celle));
  let mork = 0, n = 0;
  for (let gy = gy0; gy <= gy1; gy++) {
    const rad = gy * w;
    for (let gx = gx0; gx <= gx1; gx++) { n++; if (vekt[rad + gx] > 0.9) mork++; }
  }
  return n ? mork / n : 0;
}

/** Kartflaten i hvert av de to oppsettene. Tittelen ligger oppå, grafene ikke. */
function kartOmrade(layout) {
  const bunn = ARK.h - ARK.marg - FOT;
  if (layout === "bunn") {
    return { x: ARK.marg, y: ARK.marg, b: ARK.b - 2 * ARK.marg, h: bunn - BAND_H - LUFT - ARK.marg };
  }
  return { x: ARK.marg, y: ARK.marg, b: ARK.b - 2 * ARK.marg - KOL_B - LUFT, h: bunn - ARK.marg };
}

/**
 * Bånd nederst eller kolonne til høyre — kartet bestemmer.
 *
 * Begge oppsettene prøves, og det som gir størst målestokk vinner. Valget tas
 * alltid med full navneplass, også når nabonavnene er slått av, slik at det
 * blir det samme som byggeskriptene regnet sjøen og nabogrensene for.
 */
function velgLayout(bw, bh) {
  let best = null;
  for (const layout of ["bunn", "hoyre"]) {
    const omr = kartOmrade(layout);
    const s = Math.min((omr.b - NAVNEPLASS * 2) / bw, (omr.h - NAVNEPLASS * 2) / bh);
    if (!best || s > best.s) best = { layout, s, omr };
  }
  return best;
}

/**
 * Grafenes faste plasser.
 *
 * Rekkefølgen er alltid den samme — linjegraf, pyramide, stolper — så to
 * plakater kan leses mot hverandre. Vektene er ulike fordi behovene er ulike:
 * stolpegrafen trenger bredde til delområdenavnene, pyramiden trenger høyde
 * til aldersgruppene.
 */
function grafbokser(layout, harDel) {
  const navn = harDel ? ["folketall", "pyramide", "omrader"] : ["folketall", "pyramide"];
  const bunn = ARK.h - ARK.marg - FOT;
  const bokser = {};
  if (layout === "bunn") {
    const vekt = harDel ? [0.32, 0.29, 0.39] : [0.48, 0.52];
    const ledig = ARK.b - 2 * ARK.marg - (navn.length - 1) * GAP;
    let x = ARK.marg;
    navn.forEach((n, i) => {
      const pb = ledig * vekt[i];
      bokser[n] = { x: x + PAD, y: bunn - BAND_H + PAD, w: pb - 2 * PAD, h: BAND_H - 2 * PAD };
      x += pb + GAP;
    });
  } else {
    const vekt = harDel ? [0.29, 0.40, 0.31] : [0.46, 0.54];
    const ledig = bunn - ARK.marg - (navn.length - 1) * GAP;
    let y = ARK.marg;
    navn.forEach((n, i) => {
      const ph = ledig * vekt[i];
      bokser[n] = { x: ARK.b - ARK.marg - KOL_B + PAD, y: y + PAD, w: KOL_B - 2 * PAD, h: ph - 2 * PAD };
      y += ph + GAP;
    });
  }
  return bokser;
}

export function byggPlakat(d, valg = {}) {
  const visOmrader = valg.omrader ?? true;
  const visNaboer = valg.naboer ?? true;
  const visSjo = valg.sjo ?? true;
  const P = palett(valg.palett ?? STANDARDPALETT);

  // --- Tetthetsflate i kommunens egne meterkoordinater
  const flate = tetthetsflate(d.rutenett, d.bbox, {
    rutestorrelse: d.rutestorrelse, celle: valg.celle ?? 100,
    sigma: valg.sigma ?? 320, terskler: valg.terskler ?? TERSKLER,
  });

  // --- Tittelblokka, målt først fordi bredden avhenger av navnet
  const folke = d.folketall.verdier.at(-1);
  const folkeStr = 24;
  // Mindre enn før: 42 mm i stedet for 52. Navnet skal dominere, ikke rope.
  const navnStr = Math.max(16, Math.min(42, 250 / (Math.max(d.navn.length, 5) * BRED.fet)));
  const visFylke = d.fylke && d.fylke !== d.navn;      // Oslo er sitt eget fylke
  const tittelB = Math.max(bredde(d.navn, navnStr, BRED.fet),
    bredde(tall(folke), folkeStr, BRED.fet), 92) + 4;
  // Tittelblokka har fast høyde, uavhengig av hvor langt navnet er og om
  // kommunen har en fylkeslinje. «Oslo» og «Unjárga - Nesseby» settes i ulik
  // størrelse, men alle navn deler grunnlinje, og folketallet står på samme
  // høyde på alle 357. En serie skal flukte når plakatene henger ved siden av
  // hverandre — og uten dette hoppet tallet i animasjonens overganger.
  const NAVN_SLOT = 42 * 0.78;
  const tittelH = NAVN_SLOT + 16 + folkeStr + 9 + 12.5 + 10.5;

  // --- Oppsett og målestokk
  const [, , bw, bh] = d.bbox;
  const { layout, omr } = velgLayout(bw, bh);
  const navnePlass = visNaboer ? NAVNEPLASS : 6;
  const s = Math.min((omr.b - navnePlass * 2) / bw, (omr.h - navnePlass * 2) / bh);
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

  // --- Grafene og tegnforklaringen
  const bel = belegning(d.omriss, bandSti.slice(-2).map(b => b.ringer), pt);
  const harDel = visOmrader && (d.omrader || []).filter(x => x.bosatte > 0).length >= 3;
  const bokser = grafbokser(layout, harDel);
  // Tegnforklaringen hører til kartet og står rett under tittelen, likt på
  // alle 357, i stedet for å flyte dit det tilfeldigvis er ledig.
  // Høyden strekkes ned til tegnforklaringens panel. Ellers smyger et
  // nabonavn seg inn i springen mellom de to — «Utsira» havnet oppå
  // «227 km²» på Karmøy.
  const tittelBoks = { x: ARK.marg - 2, y: ARK.marg - 6, w: tittelB, h: tittelH + 12 };
  bokser.forklaring = {
    x: ARK.marg + PAD, y: ARK.marg + tittelH + 4 + PAD,
    w: forklaringBredde(flate.terskler.length), h: 15,
  };

  // --- SVG
  const id = `kp${d.knr}`;
  let ut = `<svg xmlns="http://www.w3.org/2000/svg" width="${ARK.b}mm" height="${ARK.h}mm" viewBox="0 0 ${ARK.b} ${ARK.h}" font-family="${SKRIFT}">`;
  ut += `<title>${esc(d.navn)} — befolkning på rutenett</title>`;
  ut += `<defs><clipPath id="${id}c">${d.omriss.map(r => `<path d="${ringTilSti(r, pt)}"/>`).join("")}</clipPath>`;
  // Kartflaten: sjøen og nabogrensene får blø ut av arket på de sidene der
  // kartet møter kanten, men stopper rent der grafene begynner. Ellers titter
  // sjøen fram i luften mellom grafpanelene.
  const kartKlipp = layout === "bunn"
    ? { x: 0, y: 0, w: ARK.b, h: ARK.h - ARK.marg - FOT - BAND_H - PAD }
    : { x: 0, y: 0, w: ARK.b - ARK.marg - KOL_B - PAD, h: ARK.h };
  ut += `<clipPath id="${id}a"><rect x="${kartKlipp.x}" y="${kartKlipp.y}" ` +
    `width="${r1(kartKlipp.w)}" height="${r1(kartKlipp.h)}"/></clipPath></defs>`;
  ut += `<rect width="${ARK.b}" height="${ARK.h}" fill="#ffffff"/>`;
  ut += LAG("sjo");

  // Sjø under alt annet. Regnet som Kartverkets kommuneflater minus det
  // kystklippede landet, så Sverige, Finland og Russland forblir hvitt.
  if (visSjo && d.sjo?.length) {
    ut += `<g clip-path="url(#${id}a)">`;
    ut += `<path d="${d.sjo.map(r => ringTilSti(r, pt)).join(" ")}" fill="${F.sjo}" fill-rule="evenodd"/>`;
    ut += `</g>`;
  }

  ut += LAG("nabogrenser");
  // Grensene mellom nabokommunene: korte streker som deler omlandet i én
  // sektor per nabo, så hvert nabonavn hører til et sted.
  if (visNaboer && d.nabogrenser?.length) {
    ut += `<g clip-path="url(#${id}a)" fill="none" stroke="${F.ink2}" stroke-width="0.7" ` +
      `stroke-linecap="round" opacity="0.75">`;
    for (const l of d.nabogrenser) ut += `<path d="${linjeTilSti(l, pt)}"/>`;
    ut += `</g>`;
  }

  // Kart: tetthetsbånd klippet til kommunen, så omriss over.
  // Hvert bånd får sin egen gruppe, slik at animasjonen kan tenne dem ett om
  // gangen. Det koster noen hundre tegn i filen og er verdt det.
  const kartG = `<g clip-path="url(#${id}a)"><g clip-path="url(#${id}c)">`;
  ut += LAG("land") + kartG + `<path d="${omrissSti}" fill="${F.land}" fill-rule="evenodd"/></g></g>`;
  bandSti.forEach((b, i) => {
    ut += LAG(`band${i}`) + kartG +
      `<path d="${b.sti}" fill="${P.skala[Math.min(b.nivå, P.skala.length - 1)]}" fill-rule="evenodd"/></g></g>`;
  });
  ut += LAG("omradegrenser");
  if (visOmrader && d.omrader?.length) {
    ut += kartG;
    for (const o of d.omrader) {
      ut += `<path d="${o.ring.map(r => ringTilSti(r, pt)).join(" ")}" fill="none" stroke="#ffffff" stroke-width="0.6" opacity="0.6" fill-rule="evenodd"/>`;
    }
    ut += `</g></g>`;
  }
  ut += LAG("omriss");
  ut += `<g clip-path="url(#${id}a)"><path d="${omrissSti}" fill="none" stroke="${F.ink}" ` +
    `stroke-width="1.3" stroke-linejoin="round" fill-rule="evenodd"/></g>`;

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

  ut += LAG("omradenavn");
  // Delområdenavn inne i kommunen. Boksene tas vare på, så nabonavnene
  // utenfor grensa kan styre unna dem — de to møtes nær grensa.
  const omrBokser = [];
  const droppet = { naboer: 0, omrader: 0, innover: 0 };
  if (visOmrader) {
    const satt = [];
    for (const o of (d.omrader || [])) {
      const [x, y] = pt([o.x, o.y]);
      const b = bredde(o.navn, T.omradeKart) + 3;
      if (dekkes(x - b / 2, y - T.omradeKart * 0.8, b, T.omradeKart * 1.1) ||
        satt.some(t => Math.abs(t.x - x) < (t.b + b) / 2 && Math.abs(t.y - y) < T.omradeKart * 1.6)) {
        droppet.omrader++; continue;
      }
      satt.push({ x, y, b });
      omrBokser.push({ x: x - b / 2, y: y - T.omradeKart * 0.78, w: b, h: T.omradeKart * 1.1 });
      // Mørkt bånd under navnet krever lys tekst, ellers forsvinner det.
      // Hvor grensen går avhenger av paletten: se lysFra i charts.js.
      const mørkt = P.lysFra < flate.terskler.length &&
        flate.verdi(o.x, o.y) >= flate.terskler[P.lysFra];
      const attr = `x="${r1(x)}" y="${r1(y)}" font-size="${T.omradeKart}" font-weight="600" text-anchor="middle"`;
      ut += medGlorie(attr, esc(o.navn), mørkt ? "#ffffff" : F.ink,
        mørkt ? P.halo : "#ffffff", 2.2);
    }
  }

  ut += LAG("nabonavn");
  // Nabokommuner utenfor grensa. Annet fylke merkes med strek og fylkesnavn,
  // ikke med farge alene.
  if (visNaboer) {
    const satt = [...omrBokser.map(b => ({ x: b.x, y: b.y, b: b.w, h: b.h }))];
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

  ut += LAG("tittel-navn");
  // --- Tittelblokk øverst til venstre, med folketallet som eget trinn.
  // Tittelen ligger oppå kartet. Det går bra over sjø og tynt befolket land,
  // men ikke over et tett bånd, så den får hvit bunn der — og bare der.
  if (morkAndel(bel, tittelBoks.x, tittelBoks.y, tittelBoks.w, tittelBoks.h) > 0.06) {
    ut += `<rect x="${r1(tittelBoks.x - 4)}" y="${r1(tittelBoks.y - 2)}" ` +
      `width="${r1(tittelBoks.w + 10)}" height="${r1(tittelBoks.h + 6)}" fill="#ffffff"/>`;
  }
  const tx = ARK.marg;
  let ty = ARK.marg + NAVN_SLOT;
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="${r1(navnStr)}" font-weight="700" fill="${F.ink}" letter-spacing="-0.4">${esc(d.navn)}</text>`;
  ty += 14;
  if (visFylke) {
    ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="11" fill="${F.ink2}" letter-spacing="3">${esc(d.fylke.toUpperCase())}</text>`;
  }
  ty += folkeStr + 4;
  // Navnet og tallene er hvert sitt lag: i animasjonen krysstones navnet mens
  // folketallet teller seg over til neste kommune.
  ut += LAG("tittel-tall");
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="${folkeStr}" font-weight="700" fill="${P.primar}">${tall(folke)}</text>`;
  ty += 8;
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="6" fill="${F.ink2}" letter-spacing="1.7">BOSATTE 1. JANUAR ${d.folketall.aar.at(-1)}</text>`;
  ty += 12.5;
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="9" fill="${F.ink2}">${esc(d.senter.tekst)}</text>`;
  ty += 10.5;
  ut += `<text x="${r1(tx)}" y="${r1(ty)}" font-size="9" fill="${F.ink2}">${tall(d.areal)} km²</text>`;

  // --- Grafene
  //
  // Hver graf får en hvit bunn. Diagramstandarden vil normalt ha bort
  // bakgrunnsfyll, men her ligger grafene oppå et kart med sjø og
  // tetthetsflater, og uten bunn leses stolpene mot hva som helst. Bunnen er
  // lesbarhet, ikke pynt: ingen ramme, ingen skygge, bare hvitt.
  // Tegnforklaringen har ingen undertittel og trenger derfor ikke hele
  // hodehøyden over seg; uten dette klippes etikettene av panelkanten.
  const g = (navn, innhold, hode = HODE_H) => {
    const b = bokser[navn];
    if (!b || !innhold) return "";
    return `<rect x="${r1(b.x - PAD)}" y="${r1(b.y - PAD)}" ` +
      `width="${r1(b.w + 2 * PAD)}" height="${r1(b.h + 2 * PAD)}" fill="#ffffff"/>` +
      `<g transform="translate(${r1(b.x)},${r1(b.y + hode)})">${innhold}</g>`;
  };
  ut += LAG("graf-folketall") + g("folketall", bokser.folketall && folketall(d, bokser.folketall, P));
  ut += LAG("graf-pyramide") + g("pyramide", bokser.pyramide && pyramide({ ...d, aarPyramide: valg.aarPyramide ?? 2026 }, bokser.pyramide, P));
  ut += LAG("graf-omrader");
  if (harDel) ut += g("omrader", bokser.omrader && omradegraf(d, bokser.omrader, P));
  ut += LAG("forklaring") + g("forklaring", bokser.forklaring && tetthetsforklaring(flate.terskler, bokser.forklaring, P), 7);

  ut += LAG("fot");
  // --- Kildelinjer og SSBs logo
  const fot = ARK.h - ARK.marg + 12;
  const kilder = [
    "Kart: bosatte på SSBs rutenett 250 m, 1. januar 2025 (NLOD).",
    "Alder og kjønn: SSB, tabell 07459. Sist oppdatert 25.02.2026.",
    "Folketall: SSB, tabell 06913, sammenslåtte tidsserier for kommuneinndelingen 2024. Sist oppdatert 15.04.2026.",
    "Grenser og sjø: Kartverket, kommuneinndelingen 2024. " +
    (d.inndeling === "bydel"
      ? "Bydeler: SSB, Klass 103, koblet til grunnkretser via korrespondanse 2815. "
      : "Delområder: SSB, Klass 1. ") +
    "Fargeskala: ColorBrewer.",
  ];
  kilder.forEach((k, i) => {
    ut += `<text x="${ARK.marg}" y="${r1(fot - (kilder.length - 1 - i) * T.kilde * 1.4)}" font-size="${T.kilde}" fill="${F.ink2}">${esc(k)}</text>`;
  });
  const logoH = 13;
  ut += logo(r1(ARK.b - ARK.marg - (LOGO_BREDDE / LOGO_HOYDE) * logoH), r1(fot - logoH + 1), logoH, F.ink);
  ut += `</svg>`;
  const { hode, lag } = splittLag(ut);
  return { svg: ut.replace(LAG_RE, ""), hode, lag, flate, bokser, droppet, layout,
    projeksjon: pt, maalestokk: s, palett: P };
}
