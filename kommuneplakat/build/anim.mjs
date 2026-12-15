// Bygger en kort animasjonsfilm av plakaten, i samme format som den: 5:7.
//
// Ingenting her tegner plakaten på nytt. poster.js leverer den ferdig oppdelt
// i navngitte lag, og filmen tenner og slukker dem. Det betyr at filmen ikke
// kan komme i utakt med plakaten: retter vi en farge eller en etikett, følger
// filmen etter av seg selv.
//
// Morfingen mellom kommunene er to ting samtidig. Kartlagene krysstones — to
// kommuner har ulik form og ulikt rutenett, og å interpolere mellom dem ville
// vært å dikte. Grafene interpoleres derimot i tallene: pyramiden endrer form
// fordi alderssammensetningen faktisk endrer seg, og folketallet teller seg
// fra den ene kommunen til den andre. Mellomverdiene er ikke statistikk og
// står ikke lenge nok til å leses som tall, men formen de beveger seg gjennom
// er ekte.
//
// Skriver én mp4 per scene; skjøtes med ffmpegs concat.
import fs from "fs";
import { execFileSync } from "child_process";
import { byggPlakat, ARK } from "../docs/js/poster.js";

const UT = "/tmp/kpfilm";          // utenfor repoet: scenene er store og midlertidige
const BREDDE = 1080;                 // 1080 × 1512, altså 5:7 som plakaten
const FPS = 30;
const SKRIFT = "'Open Sans','Segoe UI',system-ui,-apple-system,sans-serif";

// Tett by, øykommune, vidstrakt nord. Folketallet faller fra 728 714 til
// 22 074 mens arealet går motsatt vei — det er hele poenget med at plakaten
// skal finnes for alle 357.
const KOMMUNER = ["0301", "1149", "5601"];
const PALETT = "gronn";

const URL = "thomasbjornskau.github.io/maps/kommuneplakat/docs";
const INK = "#274246";
const LAND = "#f7f9f8";

// ---------------------------------------------------------------- hjelpere

const les = knr => JSON.parse(fs.readFileSync(`docs/data/kommune/${knr}.json`, "utf8"));
const klem = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Mykt inn og ut, så ingenting starter eller stopper brått. */
const mykt = u => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** Framdrift for et element som starter på `fra` og varer `lengde`. */
const trinn = (t, fra, lengde) => mykt(klem((t - fra) / lengde));
const bland = (a, b, u) => a + (b - a) * u;

function blandSerie(a, b, u) {
  if (!a || !b) return a || b;
  return a.map((v, i) => (v == null || b[i] == null ? null : Math.round(bland(v, b[i], u))));
}

/** En kommune med grafdataene gradvis byttet ut med en annens. */
function blandKommune(A, B, u) {
  return {
    ...A,
    folketall: { ...A.folketall, verdier: blandSerie(A.folketall.verdier, B.folketall.verdier, u) },
    pyramide: {
      ...A.pyramide,
      m: blandSerie(A.pyramide.m, B.pyramide.m, u),
      k: blandSerie(A.pyramide.k, B.pyramide.k, u),
    },
    areal: bland(A.areal, B.areal, u),
    // Arealet er et tall og kan gli; koordinatene er en formatert streng og
    // må bytte. Byttet legges midt i navnets krysstoning, der blikket
    // uansett er på vei fra den ene kommunen til den andre.
    senter: u >= 0.84 ? B.senter : A.senter,
  };
}

function deler(d) {
  const r = byggPlakat(d, { palett: PALETT });
  const defs = r.hode.match(/<defs>[\s\S]*?<\/defs>/)[0];
  const lag = Object.fromEntries(r.lag.map(l => [l.navn, l.svg]));
  // Båndene kommer i varierende antall; samle dem i rekkefølge
  const bånd = r.lag.filter(l => /^band\d+$/.test(l.navn)).map(l => l.svg);
  return { d, r, defs, lag, bånd };
}

/**
 * Henter ett lag, og stopper hvis navnet ikke finnes.
 *
 * Et lagnavn som ikke treffer ga tidligere tom streng, og laget falt stille ut
 * av filmen. Da feltene ble omdøpt fra delområde til område, mistet
 * oppbyggingen bydelsgrensene og bydelsnavnene uten at noe klaget. Et navn
 * som ikke finnes er en feil i koden, ikke et tomt lag.
 */
function lag(p, navn) {
  if (!(navn in p.lag)) {
    throw new Error(`Ukjent lag «${navn}». Plakaten har: ${Object.keys(p.lag).join(", ")}`);
  }
  return p.lag[navn];
}

/** Lag med gitt dekkevne. Utelates helt når det er usynlig, for fartens skyld. */
const synlig = (svg, o) => (!svg || o <= 0.004 ? "" : o >= 0.999 ? svg : `<g opacity="${o.toFixed(3)}">${svg}</g>`);

function ramme(defs, innhold) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BREDDE}" height="${Math.round(BREDDE * ARK.h / ARK.b)}" ` +
    `viewBox="0 0 ${ARK.b} ${ARK.h}" font-family="${SKRIFT}">` +
    defs + `<rect width="${ARK.b}" height="${ARK.h}" fill="#ffffff"/>` + innhold + `</svg>`;
}

/** Alle lagene til én kommune, med én felles dekkevne. Brukt i krysstoning. */
function helPlakat(p, o, utenom = []) {
  if (o <= 0.004) return "";
  const navn = ["sjo", "nabogrenser", "land", ...p.bånd.map((_, i) => `band${i}`),
    "omradegrenser", "omriss", "omradenavn", "nabonavn",
    "tittel-navn", "tittel-tall", "graf-folketall", "graf-pyramide",
    "graf-omrader", "forklaring", "fot"];
  const svg = navn.filter(n => !utenom.includes(n)).map(n => lag(p, n)).join("");
  return synlig(svg, o);
}

// ------------------------------------------------- morfing av kommunegrensa

/**
 * Morfer selve kommunegrensa fra én kommune til en annen.
 *
 * Bare hovedringen morfes — den største landmassen. Øyer og holmer kan ikke
 * pares opp meningsfullt (Oslo har 12 ringer, Karmøy over hundre), så de
 * tones. Det er hovedformen øyet følger uansett.
 *
 * Tre ting må stemme før to ringer kan interpoleres punkt for punkt:
 * de må ha like mange punkter, jevnt fordelt langs omkretsen; de må gå samme
 * vei rundt; og de må starte på «samme» sted. Starter de feil, vrir formen
 * seg om seg selv i stedet for å gli.
 */
const N_PUNKT = 220;

const areal = r => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;                                  // fortegnet sier hvilken vei den går
};

/** Kommunens største ring, projisert til arkets millimeter. */
function hovedring(p) {
  const ringer = p.d.omriss.map(r => r.map(q => p.r.projeksjon(q)));
  return ringer.reduce((a, b) => (Math.abs(areal(b)) > Math.abs(areal(a)) ? b : a));
}

/** Jevnt fordelte punkter langs ringen, uavhengig av hvor tett originalen er. */
function jevn(ring, n) {
  const lengder = [0];
  for (let i = 1; i <= ring.length; i++) {
    const a = ring[i - 1], b = ring[i % ring.length];
    lengder.push(lengder[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = lengder[ring.length];
  const ut = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const mål = (i / n) * total;
    while (j < ring.length - 1 && lengder[j + 1] < mål) j++;
    const seg = lengder[j + 1] - lengder[j];
    const f = seg > 0 ? (mål - lengder[j]) / seg : 0;
    const a = ring[j], b = ring[(j + 1) % ring.length];
    ut.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return ut;
}

/** Roterer B slik at den starter der A starter, og snur den om den går motsatt vei. */
function parre(A, B) {
  if (Math.sign(areal(A)) !== Math.sign(areal(B))) B = [...B].reverse();
  let best = 0, bestSum = Infinity;
  for (let k = 0; k < B.length; k++) {
    let sum = 0;
    // Hvert åttende punkt holder for å finne riktig rotasjon, og er 8x raskere
    for (let i = 0; i < A.length; i += 8) {
      const b = B[(i + k) % B.length];
      sum += (A[i][0] - b[0]) ** 2 + (A[i][1] - b[1]) ** 2;
    }
    if (sum < bestSum) { bestSum = sum; best = k; }
  }
  return B.map((_, i) => B[(i + best) % B.length]);
}

function morfRing(A, B, u) {
  return A.map((a, i) => [a[0] + (B[i][0] - a[0]) * u, a[1] + (B[i][1] - a[1]) * u]);
}

const sti = r => "M" + r.map(q => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("L") + "Z";

// ---------------------------------------------------------------- scenene

/**
 * Scene 1: plakaten bygges opp, ett lag om gangen.
 * Sjøen, så landet, så befolkningen klasse for klasse — lysest først, så
 * tettest. Det er den rekkefølgen som forteller noe: man ser hvor folk samler
 * seg. Så navnene, tittelen, og grafene til slutt.
 */
function scene1(p, sek) {
  const n = Math.round(sek * FPS);
  const rammer = [];
  for (let i = 0; i < n; i++) {
    const t = i / FPS;
    let s = "";
    s += synlig(lag(p, "sjo"), trinn(t, 0.2, 0.7));
    s += synlig(lag(p, "land"), trinn(t, 0.7, 0.6));
    s += synlig(lag(p, "omriss"), trinn(t, 0.9, 0.7));
    // Båndene tennes nedenfra i skalaen, 0,28 s mellom hvert
    p.bånd.forEach((b, j) => { s += synlig(b, trinn(t, 1.5 + j * 0.28, 0.5)); });
    const etterBånd = 1.5 + p.bånd.length * 0.28;
    s += synlig(lag(p, "omradegrenser"), trinn(t, etterBånd, 0.5));
    s += synlig(lag(p, "nabogrenser"), trinn(t, etterBånd + 0.1, 0.5));
    s += synlig(lag(p, "omradenavn"), trinn(t, etterBånd + 0.35, 0.5));
    s += synlig(lag(p, "nabonavn"), trinn(t, etterBånd + 0.55, 0.5));
    s += synlig(lag(p, "tittel-navn"), trinn(t, etterBånd + 0.9, 0.5));
    s += synlig(lag(p, "tittel-tall"), trinn(t, etterBånd + 1.15, 0.5));
    s += synlig(lag(p, "forklaring"), trinn(t, etterBånd + 1.3, 0.4));
    s += synlig(lag(p, "graf-folketall"), trinn(t, etterBånd + 1.6, 0.45));
    s += synlig(lag(p, "graf-pyramide"), trinn(t, etterBånd + 1.85, 0.45));
    s += synlig(lag(p, "graf-omrader"), trinn(t, etterBånd + 2.1, 0.45));
    s += synlig(lag(p, "fot"), trinn(t, etterBånd + 2.4, 0.5));
    rammer.push(ramme(p.defs, s));
  }
  return rammer;
}

/**
 * Scene 2 og 3: morfing til neste kommune, så en pause på den nye.
 *
 * Overgangen går i tre faser i stedet for én samlet krysstoning. Prøvde jeg
 * alt på én gang, lå to sett nabonavn, to tegnforklaringer og to
 * områdegrafer oppå hverandre i et helt sekund, og bildet ble grøt.
 *
 *   1. Etikettene til den gamle kommunen går ut.
 *   2. Kartet krysstones.
 *   3. Etikettene til den nye kommunen kommer inn.
 *
 * Gjennom hele overgangen teller folketallet seg over, og pyramiden og
 * folketallskurven regnes om for hver rute. Kartet kan ikke interpoleres —
 * to kommuner har ulik form og ulikt rutenett — men tallene kan, og det er
 * den bevegelsen som binder de to plakatene sammen.
 */
const BAKGRUNN_LAG = ["sjo", "nabogrenser"];
const FYLL_LAG = p => ["land", ...p.bånd.map((_, i) => `band${i}`), "omradegrenser"];
const ETIKETT_LAG = ["omradenavn", "nabonavn", "tittel-navn", "forklaring"];
const MORF_LAG = ["graf-folketall", "graf-pyramide", "tittel-tall"];

const samle = (p, navn, o) => synlig(navn.map(n => lag(p, n)).join(""), o);

function morf(A, B, morfSek, holdSek) {
  const nM = Math.round(morfSek * FPS), nH = Math.round(holdSek * FPS);
  const rammer = [];
  // Hovedringene pares opp én gang, ikke per rute
  const rA = jevn(hovedring(A), N_PUNKT);
  const rB = parre(rA, jevn(hovedring(B), N_PUNKT));

  for (let i = 0; i < nM; i++) {
    const u = i / (nM - 1);
    const flate = mykt(klem((u - 0.18) / 0.5));       // fyllet veksler
    const utEtikett = 1 - mykt(klem(u / 0.24));
    const innEtikett = mykt(klem((u - 0.7) / 0.3));
    const grense = mykt(u);                            // grensa gjennom hele
    const ring = morfRing(rA, rB, grense);

    let s = "";
    s += samle(A, BAKGRUNN_LAG, 1 - flate);
    s += samle(B, BAKGRUNN_LAG, flate);
    // Den morfende formen fylles med landfarge FØR de to kommunenes egne
    // flater legges oppå. Uten dette er formen tom innvendig midtveis, fordi
    // hver kommunes bånd bare dekker der den selv ligger, og da leses den som
    // et omriss over sjø i stedet for som land.
    // Flatene klippes til den morfende formen. Uten det stikker Oslos tette
    // bånd utenfor grensa så snart formen har begynt å trekke seg bort, og
    // det leses som at fyllet renner ut av kommunen.
    const d = sti(ring);
    s += `<clipPath id="mk"><path d="${d}"/></clipPath>`;
    s += `<path d="${d}" fill="${LAND}"/>`;
    s += `<g clip-path="url(#mk)">`;
    s += samle(A, FYLL_LAG(A), 1 - flate);
    s += samle(B, FYLL_LAG(B), flate);
    s += `</g>`;
    // Grensa er det blikket følger. Øyer og holmer kan ikke pares opp — Oslo
    // har 12 ringer, Karmøy over hundre — så de tones med fyllet, mens
    // hovedformen glir.
    s += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.3" ` +
      `stroke-linejoin="round" stroke-linecap="round"/>`;
    s += samle(A, ETIKETT_LAG, utEtikett);
    s += samle(B, ETIKETT_LAG, innEtikett);
    // Stolpegrafen ligger i båndet nederst, langt fra kartet, og trenger ikke
    // vente på det. Den bytter raskt, så det ikke står et hull der i et sekund.
    s += samle(A, ["graf-omrader"], 1 - mykt(klem((u - 0.3) / 0.14)));
    s += samle(B, ["graf-omrader"], mykt(klem((u - 0.48) / 0.16)));
    const mellom = deler(blandKommune(A.d, B.d, mykt(u)));
    for (const n of MORF_LAG) s += lag(mellom, n);
    s += A.lag.fot;
    rammer.push(ramme(A.defs + B.defs + mellom.defs, s));
  }
  const stille = ramme(B.defs, helPlakat(B, 1));
  for (let i = 0; i < nH; i++) rammer.push(stille);
  return rammer;
}

/**
 * Scene 4: plakaten trer tilbake og teksten kommer fram.
 */
function payoff(p, sek) {
  const n = Math.round(sek * FPS);
  const rammer = [];
  const linjer = [
    { t: "Kommuneplakat", y: 318, str: 34, vekt: 700, farge: "#274246", fra: 0.5 },
    { t: "Hvor folk bor, i din kommune.", y: 350, str: 13, vekt: 400, farge: "#5e787a", fra: 0.9 },
    { t: "Én til hver rådhusvegg.", y: 415, str: 20, vekt: 700, farge: "#006d2c", fra: 1.6 },
    { t: URL, y: 458, str: 9.5, vekt: 400, farge: "#5e787a", fra: 2.3 },
  ];
  for (let i = 0; i < n; i++) {
    const t = i / FPS;
    // Plakaten faller tilbake til et svakt bakteppe
    const bak = bland(1, 0.07, trinn(t, 0.1, 1.0));
    let s = helPlakat(p, bak);
    for (const l of linjer) {
      const o = trinn(t, l.fra, 0.7);
      if (o <= 0.004) continue;
      // Løftes de siste millimeterne på plass mens den tones inn
      const dy = (1 - o) * 5;
      s += `<g opacity="${o.toFixed(3)}"><text x="${ARK.b / 2}" y="${(l.y + dy).toFixed(1)}" ` +
        `font-size="${l.str}" font-weight="${l.vekt}" fill="${l.farge}" text-anchor="middle">${l.t}</text></g>`;
    }
    rammer.push(ramme(p.defs, s));
  }
  return rammer;
}

// ---------------------------------------------------------------- rendering

function skriv(rammer, navn) {
  const mappe = `${UT}/${navn}`;
  fs.rmSync(mappe, { recursive: true, force: true });
  fs.mkdirSync(mappe, { recursive: true });
  rammer.forEach((svg, i) => fs.writeFileSync(`${mappe}/${String(i).padStart(4, "0")}.svg`, svg));
  return mappe;
}

function main() {
  fs.mkdirSync(UT, { recursive: true });
  const deltakere = KOMMUNER.map(k => deler(les(k)));
  console.log("kommuner:", deltakere.map(p => `${p.d.navn} (${p.bånd.length} bånd)`).join(", "));

  const scener = [
    ["1-oppbygging", scene1(deltakere[0], 14)],
    ["2-morf", morf(deltakere[0], deltakere[1], 2.6, 3.4)],
    ["3-morf", morf(deltakere[1], deltakere[2], 2.6, 3.4)],
    ["4-payoff", payoff(deltakere[2], 5.5)],
  ];
  let sum = 0;
  for (const [navn, rammer] of scener) {
    const mappe = skriv(rammer, navn);
    sum += rammer.length;
    console.log(`${navn}: ${rammer.length} ruter (${(rammer.length / FPS).toFixed(1)} s) -> ${mappe}`);
  }
  console.log(`til sammen ${sum} ruter, ${(sum / FPS).toFixed(1)} sekunder`);
  fs.writeFileSync(`${UT}/scener.txt`, scener.map(([n]) => n).join("\n") + "\n");
}

main();
