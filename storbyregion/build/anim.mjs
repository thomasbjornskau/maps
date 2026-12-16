// Bygger rutene til en kort film om storbyregionene, som SVG per ramme.
// build/film.sh rasteriserer dem og setter sammen mp4-en.
//
// Hvorfor denne filmen ser ut som den gjør:
//
// Plakatens farger ER kjøretid. Da skal filmen vise nettopp det: regionen
// vokser utover fra byen, belte for belte, mens tallet i hjørnet sier hvor
// langt ut vi er kommet. Det er ikke pynt — det er plakatens eneste påstand,
// animert.
//
// Mellom regionene morfes silhuetten. Flate for flate lar seg ikke morfe når
// Oslo har 45 kommuner og Bergen 11; de kan ikke parres. Men omrisset er én
// figur, og det er den figuren man kjenner igjen som «Oslo» eller «Bergen».
// Innmaten krysstoner under, der silhuetten er på sitt mest ugjenkjennelige.
//
// Teksten på plakaten er ikke med. Kildelinjen er 4,4 punkter; på 1080 piksler
// bred film er den noen grå piksler. Det som ikke kan leses, skal ikke stå.
//
// Sjøen er heller ikke med, og det var et valg mot første utkast. På plakaten
// blør sjøen ut til alle fire kanter, så den har ingen synlig kant. Her ligger
// kartet midt i ruta med hvitt rundt, og da ble sjøen et blått rektangel som
// leses som en feil. Landet mot hvitt er dessuten skarpere på 1080 piksler.
//
// Formatet er 4:5, ikke plakatens nesten kvadratiske 25:26. Filmen er sin egen
// gjenstand: 4:5 er det høyeste formatet de sosiale flatene viser i full
// bredde, og høyden gir tittelen sitt eget felt uten å stjele fra kartet.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ARK, SONEFARGE, F } from "../docs/js/poster.js";

const HER = path.dirname(fileURLToPath(import.meta.url));
const UT = "/tmp/srfilm";              // utenfor repoet: rammene er store og midlertidige
const BREDDE = 1080;
const FILM = { b: 500, h: 625 };       // 4:5 i samme millimeter som plakaten
const HOYDE = Math.round(BREDDE * FILM.h / FILM.b);
const FPS = 30;
const SKRIFT = "'Open Sans','Segoe UI',system-ui,-apple-system,sans-serif";

// Fire regioner som er ulike nok til at morfingen har noe å si: hovedstaden,
// en vestlandsby mellom fjorder, en innlandsby, og en i nord der terskelen
// er en annen.
const REGIONER = ["0301", "4601", "5001", "5501"];
const URL = "thomasbjornskau.github.io/maps/storbyregion/docs";

const les = s => JSON.parse(fs.readFileSync(path.join(HER, "..", "docs", "data", `${s}.json`), "utf8"));

// ------------------------------------------------------------ småverktøy

const klem = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mykt = u => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const trinn = (t, fra, lengde) => mykt(klem((t - fra) / lengde));
const nf = new Intl.NumberFormat("nb-NO");
const tusen = v => (v / 1000).toLocaleString("nb-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const synlig = (svg, o) => (!svg || o <= 0.004 ? "" : o >= 0.999 ? svg : `<g opacity="${o.toFixed(3)}">${svg}</g>`);
const sti = r => "M" + r.map(q => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("L") + "Z";

/**
 * Felles ramme for alle regionene. Kartet må ligge i samme rute hele veien,
 * ellers hopper det ved hvert bytte, og hoppet blir det man ser i stedet for
 * morfingen.
 */
const RUTE = { x: 30, y: 152, b: FILM.b - 60, h: 398 };

/** Projeksjon som legger regionens land midt i den felles ruta. */
function projeksjon(d) {
  const [lx0, ly0, lx1, ly1] = d.landbbox;
  const bw = lx1 - lx0, bh = ly1 - ly0;
  const s = Math.min(RUTE.b / bw, RUTE.h / bh);
  const ox = RUTE.x + (RUTE.b - bw * s) / 2;
  const oy = RUTE.y + (RUTE.h - bh * s) / 2;
  return ([x, y]) => [ox + (x - lx0) * s, oy + (ly1 - y) * s];
}

// ------------------------------------------------------------ morfing
// Samme maskineri som i kommuneplakat-filmen: jevn punktfordeling, så
// rotasjon slik at de to ringene starter samme sted. Uten det siste vrir
// figuren seg om seg selv i stedet for å gli.

const N_PUNKT = 260;

const areal = r => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
};

/** Regionens største omrissring, i arkets millimeter. */
function hovedring(d, pt) {
  const ringer = d.omriss.map(r => r.map(pt));
  return ringer.reduce((a, b) => (Math.abs(areal(b)) > Math.abs(areal(a)) ? b : a));
}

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

function parre(A, B) {
  if (Math.sign(areal(A)) !== Math.sign(areal(B))) B = [...B].reverse();
  let best = 0, bestSum = Infinity;
  for (let k = 0; k < B.length; k++) {
    let sum = 0;
    for (let i = 0; i < A.length; i += 8) {
      const b = B[(i + k) % B.length];
      sum += (A[i][0] - b[0]) ** 2 + (A[i][1] - b[1]) ** 2;
    }
    if (sum < bestSum) { bestSum = sum; best = k; }
  }
  return B.map((_, i) => B[(i + best) % B.length]);
}

const morfRing = (A, B, u) => A.map((a, i) => [a[0] + (B[i][0] - a[0]) * u, a[1] + (B[i][1] - a[1]) * u]);

// ------------------------------------------------------------ tegning

function ramme(innhold) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BREDDE}" height="${HOYDE}" ` +
    `viewBox="0 0 ${FILM.b} ${FILM.h}" font-family="${SKRIFT}">` +
    `<rect width="${FILM.b}" height="${FILM.h}" fill="#ffffff"/>${innhold}</svg>`;
}

/** Kommuneflatene i ett belte. */
function belte(d, pt, sone, o) {
  if (o <= 0.004) return "";
  const i = d.kommuner.filter(k => k.sone === sone);
  if (!i.length) return "";
  const farge = SONEFARGE[Math.min(sone, SONEFARGE.length - 1)];
  const p = i.map(k => `<path d="${k.ring.map(r => sti(r.map(pt))).join(" ")}" fill="${farge}" fill-rule="evenodd"/>`).join("");
  return synlig(`<g stroke="#ffffff" stroke-width="0.7" stroke-linejoin="round">${p}</g>`, o);
}

/** Hele kartet med alle belter på én gang, til krysstoning. */
const heltKart = (d, pt, o) =>
  synlig([0, 1, 2, 3, 4].map(s => belte(d, pt, s, 1)).join(""), o);

function tittel(d, o, oTall) {
  if (o <= 0.004) return "";
  const deler = d.tittel.split(" og ");
  const navn = deler[0].toUpperCase();
  // TRONDHEIM gikk rett inn i folketallet til høyre. Skriften krymper heller
  // enn at de to møtes. Budsjettet er bredden fram til tallfeltet, minus luft;
  // faktoren er målt på gjengitt tekst, ikke gjettet — første anslag på 0,56
  // var for raust, og TRONDHEIM rørte fortsatt tallet.
  const str = Math.min(46, 215 / (navn.length * 0.62));
  let s = `<text x="40" y="78" font-size="${str.toFixed(1)}" font-weight="300" letter-spacing="0.8" fill="${F.ink}">${navn}</text>`;
  s += `<text x="40" y="124" font-size="34" font-weight="300" fill="${F.ink2}">og ${deler[1] || "omegn"}</text>`;
  s = synlig(s, o);
  // Folketallet kommer etter navnet, når beltene er ferdig lagt
  s += synlig(`<text x="${FILM.b - 40}" y="78" font-size="40" text-anchor="end" font-weight="600" fill="${F.ink}">` +
    `${d.folketall >= 1e6 ? (d.folketall / 1e6).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " mill." : nf.format(d.folketall)}</text>` +
    `<text x="${FILM.b - 40}" y="106" font-size="15" text-anchor="end" fill="${F.ink2}">innbyggere</text>`, oTall);
  return s;
}

/**
 * Beltetelleren nede til venstre. Den sier hva fargen som nettopp kom inn,
 * betyr — og det er hele plakatens påstand: fargen er minutter, ikke størrelse.
 */
function teller(d, sone, o) {
  if (o <= 0.004 || sone < 0) return "";
  const g = d.soner;
  const merke = sone === 0 ? d.senternavn
    : sone === 1 ? `under ${g[0]} minutter`
      : sone <= g.length ? `${g[sone - 2]}–${g[sone - 1]} minutter`
        : `over ${g[g.length - 1]} minutter`;
  const folk = d.folketallPerSone[String(sone)] ?? 0;
  const farge = SONEFARGE[Math.min(sone, SONEFARGE.length - 1)];
  return synlig(
    `<circle cx="52" cy="${FILM.h - 62}" r="9" fill="${farge}"/>` +
    `<text x="72" y="${FILM.h - 66}" font-size="21" font-weight="600" fill="${F.ink}">${merke}</text>` +
    `<text x="72" y="${FILM.h - 44}" font-size="17" fill="${F.ink2}">${tusen(folk)} tusen</text>`, o);
}

/**
 * Regelen, som telleren lander på når alle beltene er inne. Å bli stående på
 * «over 90 minutter» ville latt det siste beltet se ut som konklusjonen. Det
 * er terskelen som er konklusjonen — og den er ikke den samme overalt, så
 * Tromsø sier 160 der Oslo sier 95.
 */
function regel(d, o) {
  if (o <= 0.004) return "";
  return synlig(
    `<text x="40" y="${FILM.h - 66}" font-size="21" font-weight="600" fill="${F.ink}">` +
    `Under ${Math.round(d.terskelMin)} minutter med bil</text>` +
    `<text x="40" y="${FILM.h - 44}" font-size="17" fill="${F.ink2}">fra ${d.senternavn}</text>`, o);
}

// ------------------------------------------------------------ scenene

/**
 * Én region: byen først, så belte for belte utover, med telleren som sier
 * hvor mange minutter fargen står for. Til slutt folketallet.
 */
function scene(d, sek, fraMorf = false) {
  const pt = projeksjon(d);
  const n = Math.round(sek * FPS);
  const ruter = [];
  const BELTE = 0.62;                   // sekunder per belte
  // Første region bygges fra ingenting; de neste overtar senterkommunen fra
  // morfingen og bygger videre utover derfra.
  const START = fraMorf ? -0.45 : 0.9;
  for (let i = 0; i < n; i++) {
    const t = i / FPS;
    let ut = "";
    let sist = -1;
    for (let s = 0; s <= 4; s++) {
      const fra = START + s * BELTE;
      const o = s === 0 && fraMorf ? 1 : trinn(t, fra, 0.5);
      ut += belte(d, pt, s, o);
      if (o > 0.5 && d.folketallPerSone[String(s)]) sist = s;
    }
    const ferdig = START + 5 * BELTE;
    ut += tittel(d, fraMorf ? 1 : trinn(t, 0.1, 0.5), trinn(t, ferdig + 0.2, 0.5));
    // Telleren viker for regelen når siste belte er lagt. De to byttes med
    // et lite opphold imellom, ikke krysstones: de står på samme linje, og
    // halvgjennomsiktige oppå hverandre ble de to teksters grøt.
    ut += teller(d, sist, (sist < 0 ? 0 : 1) * (1 - trinn(t, ferdig + 0.25, 0.25)));
    ut += regel(d, trinn(t, ferdig + 0.62, 0.3));
    ruter.push(ramme(ut));
  }
  return ruter;
}

/**
 * Overgangen. Silhuetten morfes; innmaten til A toner ut først og B toner inn
 * sist, så det mest ugjenkjennelige av morfingen skjer bak en ensfarget figur
 * i stedet for bak et kart som ikke stemmer med noe.
 */
function overgang(A, B, sek) {
  const ptA = projeksjon(A), ptB = projeksjon(B);
  const rA = jevn(hovedring(A, ptA), N_PUNKT);
  const rB = parre(rA, jevn(hovedring(B, ptB), N_PUNKT));
  const n = Math.round(sek * FPS);
  const ruter = [];
  for (let i = 0; i < n; i++) {
    const u = mykt(i / (n - 1));
    const silhuett = `<path d="${sti(morfRing(rA, rB, u))}" fill="${SONEFARGE[2]}"/>`;
    let ut = synlig(heltKart(A, ptA, 1), 1 - mykt(klem(u / 0.3)));
    ut += synlig(silhuett, mykt(klem(u / 0.25)) * (1 - mykt(klem((u - 0.72) / 0.28))));
    // Morfingen lander på senterkommunen alene, ikke på hele kartet. Lander
    // den på alt, står bildet ett øyeblikk ferdig før neste scene begynner på
    // null igjen — og det blinket var det eneste man så.
    ut += synlig(belte(B, ptB, 0, 1), mykt(klem((u - 0.7) / 0.3)));
    ut += tittel(A, 1 - mykt(klem(u / 0.3)), 0);
    ut += tittel(B, mykt(klem((u - 0.68) / 0.32)), 0);
    ruter.push(ramme(ut));
  }
  return ruter;
}

/** Sluttbildet: hva dette er, og hvor det ligger. */
function slutt(sek) {
  const n = Math.round(sek * FPS);
  const ruter = [];
  for (let i = 0; i < n; i++) {
    const t = i / FPS;
    let ut = synlig(`<text x="${FILM.b / 2}" y="${FILM.h / 2 - 34}" font-size="46" font-weight="300" ` +
      `text-anchor="middle" letter-spacing="0.8" fill="${F.ink}">TI STORBYREGIONER</text>`, trinn(t, 0.15, 0.6));
    ut += synlig(`<text x="${FILM.b / 2}" y="${FILM.h / 2 + 10}" font-size="23" text-anchor="middle" fill="${F.ink2}">` +
      `Avgrenset etter kjøretid fra byen</text>`, trinn(t, 0.5, 0.6));
    // Fargeprøvene gjentar påstanden én siste gang
    ut += synlig(SONEFARGE.map((f, j) =>
      `<circle cx="${FILM.b / 2 - 76 + j * 38}" cy="${FILM.h / 2 + 58}" r="13" fill="${f}"/>`).join(""), trinn(t, 0.9, 0.6));
    ut += synlig(`<text x="${FILM.b / 2}" y="${FILM.h / 2 + 124}" font-size="18" text-anchor="middle" fill="${F.ink2}">${URL}</text>`,
      trinn(t, 1.3, 0.6));
    ruter.push(ramme(ut));
  }
  return ruter;
}

// ------------------------------------------------------------ kjøring

function skriv(navn, ruter) {
  const mappe = path.join(UT, navn);
  fs.rmSync(mappe, { recursive: true, force: true });
  fs.mkdirSync(mappe, { recursive: true });
  ruter.forEach((svg, i) => fs.writeFileSync(path.join(mappe, String(i + 1).padStart(4, "0") + ".svg"), svg));
  return navn;
}

const d = REGIONER.map(les);
fs.mkdirSync(UT, { recursive: true });
const scener = [];
d.forEach((x, i) => {
  scener.push(skriv(`s${i}`, scene(x, i === 0 ? 5.4 : 4.9, i > 0)));
  if (i < d.length - 1) scener.push(skriv(`m${i}`, overgang(x, d[i + 1], 1.7)));
});
scener.push(skriv("slutt", slutt(3.4)));
fs.writeFileSync(path.join(UT, "scener.txt"), scener.join("\n") + "\n");

const n = scener.reduce((a, s) => a + fs.readdirSync(path.join(UT, s)).length, 0);
console.log(`${scener.length} scener, ${n} ruter, ${(n / FPS).toFixed(1)} s, ${BREDDE}×${HOYDE}`);
