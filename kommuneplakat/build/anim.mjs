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
    "delomradegrenser", "omriss", "delomradenavn", "nabonavn",
    "tittel-navn", "tittel-tall", "graf-folketall", "graf-pyramide",
    "graf-delomrader", "forklaring", "fot"];
  const svg = navn.filter(n => !utenom.includes(n)).map(n => p.lag[n] || "").join("");
  return synlig(svg, o);
}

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
    s += synlig(p.lag.sjo, trinn(t, 0.2, 0.7));
    s += synlig(p.lag.land, trinn(t, 0.7, 0.6));
    s += synlig(p.lag.omriss, trinn(t, 0.9, 0.7));
    // Båndene tennes nedenfra i skalaen, 0,28 s mellom hvert
    p.bånd.forEach((b, j) => { s += synlig(b, trinn(t, 1.5 + j * 0.28, 0.5)); });
    const etterBånd = 1.5 + p.bånd.length * 0.28;
    s += synlig(p.lag.delomradegrenser, trinn(t, etterBånd, 0.5));
    s += synlig(p.lag.nabogrenser, trinn(t, etterBånd + 0.1, 0.5));
    s += synlig(p.lag.delomradenavn, trinn(t, etterBånd + 0.35, 0.5));
    s += synlig(p.lag.nabonavn, trinn(t, etterBånd + 0.55, 0.5));
    s += synlig(p.lag["tittel-navn"], trinn(t, etterBånd + 0.9, 0.5));
    s += synlig(p.lag["tittel-tall"], trinn(t, etterBånd + 1.15, 0.5));
    s += synlig(p.lag.forklaring, trinn(t, etterBånd + 1.3, 0.4));
    s += synlig(p.lag["graf-folketall"], trinn(t, etterBånd + 1.6, 0.45));
    s += synlig(p.lag["graf-pyramide"], trinn(t, etterBånd + 1.85, 0.45));
    s += synlig(p.lag["graf-delomrader"], trinn(t, etterBånd + 2.1, 0.45));
    s += synlig(p.lag.fot, trinn(t, etterBånd + 2.4, 0.5));
    rammer.push(ramme(p.defs, s));
  }
  return rammer;
}

/**
 * Scene 2 og 3: morfing til neste kommune, så en pause på den nye.
 *
 * Overgangen går i tre faser i stedet for én samlet krysstoning. Prøvde jeg
 * alt på én gang, lå to sett nabonavn, to tegnforklaringer og to
 * delområdegrafer oppå hverandre i et helt sekund, og bildet ble grøt.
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
const KART_LAG = p => ["sjo", "nabogrenser", "land", ...p.bånd.map((_, i) => `band${i}`),
  "delomradegrenser", "omriss"];
const ETIKETT_LAG = ["delomradenavn", "nabonavn", "tittel-navn", "graf-delomrader", "forklaring"];
const MORF_LAG = ["graf-folketall", "graf-pyramide", "tittel-tall"];

const samle = (p, navn, o) => synlig(navn.map(n => p.lag[n] || "").join(""), o);

function morf(A, B, morfSek, holdSek) {
  const nM = Math.round(morfSek * FPS), nH = Math.round(holdSek * FPS);
  const rammer = [];
  for (let i = 0; i < nM; i++) {
    const u = i / (nM - 1);
    const kart = mykt(klem((u - 0.22) / 0.42));      // fase 2
    const utEtikett = 1 - mykt(klem(u / 0.26));      // fase 1
    const innEtikett = mykt(klem((u - 0.68) / 0.32));// fase 3
    const tall = mykt(u);

    let s = "";
    s += samle(A, KART_LAG(A), 1 - kart);
    s += samle(B, KART_LAG(B), kart);
    s += samle(A, ETIKETT_LAG, utEtikett);
    s += samle(B, ETIKETT_LAG, innEtikett);
    // De tre lagene som faktisk kan interpoleres, regnet om for hver rute
    const mellom = deler(blandKommune(A.d, B.d, tall));
    for (const n of MORF_LAG) s += mellom.lag[n] || "";
    s += A.lag.fot;                                   // kildelinjene er like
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
    ["1-oppbygging", scene1(deltakere[0], 9.5)],
    ["2-morf", morf(deltakere[0], deltakere[1], 1.8, 3.2)],
    ["3-morf", morf(deltakere[1], deltakere[2], 1.8, 3.2)],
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
