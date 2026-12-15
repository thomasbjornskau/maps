// Smågrafer til plakaten, tegnet som SVG-strenger i millimeter.
//
// Følger SSB-diagramstandarden: stolper fra null, rette hjørner, støttelinjer
// #d9dfe0, nullinje #a9b5b7, enhet over aksen, norsk tallformat, direkte
// merking i stedet for tegnforklaring.
//
// Ett bevisst avvik fra standarden: fargene er ColorBrewers, ikke SSBs
// diagrampalett. Plakaten er først og fremst et kart, og ColorBrewers
// sekvensielle skalaer er bygd og testet nettopp for klasseinndelte kartflater
// — jevne trinn i lyshet, kontrollert mot fargeblindhet. SSBs egen grønnskala
// er avledet av merkevarefargen og har ikke samme kontroll. Standardens egen
// rangorden setter dataene og leseren over designsystemet, og her er dette
// forskjellen på et kart som kan leses og et som ikke kan det.
//
// Skriftstørrelsene er satt for en plakat på 50 × 70 cm, lest på en armlengdes
// til et par meters avstand — ikke for en skjermgraf.

const CB = {
  // ColorBrewer, 6 klasser. Hentet fra pakken colorbrewer 1.7.0 (Cynthia Brewer,
  // Mark Harrower og Pennsylvania State University), ikke skrevet av minnet.
  Greens: ["#edf8e9", "#c7e9c0", "#a1d99b", "#74c476", "#31a354", "#006d2c"],
  Blues:  ["#eff3ff", "#c6dbef", "#9ecae1", "#6baed6", "#3182bd", "#08519c"],
  YlOrRd: ["#ffffb2", "#fed976", "#feb24c", "#fd8d3c", "#f03b20", "#bd0026"],
};

/**
 * De tre valgbare fargene.
 *
 * `primar` er skalaens mørke ende og brukes til folketallskurven og
 * delområdestolpene, så graf og kart hører sammen. `sekundar` er den andre
 * kategorien i pyramiden: kjønn er kategorier, ikke mengder, så de to må ha
 * hver sin kulør og kan ikke være to trinn på samme skala.
 *
 * Sjøen er den samme i alle tre. Da betyr den det samme uansett hvilken farge
 * kartet har, og det er mer verdt enn at den matcher skalaen.
 */
export const PALETTER = {
  gronn: {
    navn: "Grønn", kilde: "ColorBrewer Greens",
    skala: CB.Greens, primar: "#006d2c", sekundar: "#762a83",
  },
  bla: {
    navn: "Blå", kilde: "ColorBrewer Blues",
    skala: CB.Blues, primar: "#08519c", sekundar: "#d95f02",
  },
  rodgul: {
    navn: "Rød-gul", kilde: "ColorBrewer YlOrRd",
    skala: CB.YlOrRd, primar: "#bd0026", sekundar: "#2c7fb8",
  },
};

export const STANDARDPALETT = "gronn";

/** WCAG-relativ luminans, til kontrastregningen under. */
function luminans(hex) {
  const k = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
}

const kontrastMotHvit = hex => 1.05 / (luminans(hex) + 0.05);

/**
 * Fra hvilket trinn i skalaen skal navn settes i hvitt?
 *
 * Dette kan ikke være et fast tall. Trinn 4 er mørk grønn og bærer hvit tekst
 * fint, men trinn 4 i den rød-gule skalaen er #fd8d3c — der gir hvit tekst
 * rundt 2,3:1, og navnet forsvinner. Terskelen regnes derfor av fargens
 * faktiske luminans: hvit tekst brukes først når den gir minst 3:1, som er
 * kravet for store tegn.
 */
function lysFra(skala) {
  const i = skala.findIndex(c => kontrastMotHvit(c) >= 3);
  return i < 0 ? skala.length : i;
}

for (const p of Object.values(PALETTER)) {
  p.lysFra = lysFra(p.skala);
  p.halo = p.skala[p.skala.length - 1];
}

export const palett = navn => PALETTER[navn] || PALETTER[STANDARDPALETT];

/** Nøytrale farger. Felles for alle paletter. */
export const F = {
  ink: "#274246", ink2: "#5e787a", grid: "#d9dfe0", zero: "#a9b5b7",
  sjo: "#cfdffa", sjoKant: "#9fb6d8", land: "#f7f9f8",
};

/** Skriftstørrelser i millimeter, samlet så hierarkiet kan leses av én gang. */
export const T = {
  grafTittel: 7.0, grafUnder: 4.4,     // overskrift og undertittel på smågrafene
  akse: 4.0, aksenavn: 4.0,            // aksetall og benevning
  etikett: 4.2, serie: 5.2,            // dataetiketter og direkte merking
  omradeKart: 5.6,                  // områdenavn inne i kartet
  nabo: 6.2, naboFylke: 4.0,           // nabokommuner utenfor grensa
  forklaringTittel: 4.8, forklaring: 4.0,
  kilde: 3.8,
};

const nf = new Intl.NumberFormat("nb-NO");
export const tall = v => (v == null ? "–" : nf.format(Math.round(v)));
const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const r1 = v => Math.round(v * 10) / 10;
// Grovt anslag på tekstbredde, nok til å reservere plass.
const bredde = (s, str) => String(s).length * str * 0.54;

function txt(x, y, s, o = {}) {
  const a = [`x="${r1(x)}"`, `y="${r1(y)}"`, `font-size="${o.size ?? T.etikett}"`,
    `fill="${o.fill ?? F.ink}"`, `font-weight="${o.weight ?? 400}"`];
  if (o.anchor) a.push(`text-anchor="${o.anchor}"`);
  if (o.ls) a.push(`letter-spacing="${o.ls}"`);
  return `<text ${a.join(" ")}>${esc(s)}</text>`;
}

// Pene aksetrinn: 1, 2, 2.5 eller 5 ganger en tierpotens.
function trinn(maks, mål = 4) {
  const rått = maks / mål, p = Math.pow(10, Math.floor(Math.log10(rått)));
  const f = rått / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

/** Høyden overskrift og undertittel tar over grafflaten. */
export const HODE_H = 14;

/** Overskrift + undertittel som hver graf deler. */
function hode(tittel, under) {
  return txt(0, -5.6, tittel, { size: T.grafTittel, weight: 700 }) +
    (under ? txt(0, -0.8, under, { size: T.grafUnder, fill: F.ink2 }) : "");
}

/**
 * Befolkningspyramide. Menn til venstre, kvinner til høyre, begge fra null.
 * Aldersgruppene er 5-årige; siste gruppe er «100 år og over».
 */
export function pyramide(d, b, P) {
  const { m, k, steg, maks: maksAlder } = d.pyramide;
  if (!m?.length) return "";
  const n = m.length;
  const top = Math.max(...m, ...k) || 1;
  const t = trinn(top, 2), aksMaks = Math.ceil(top / t) * t;

  const navnBredde = 19, gap = 4;
  const halv = (b.w - navnBredde - gap) / 2;
  const topp = 10;                         // rom til «Menn»/«Kvinner» i flaten
  const hoyde = b.h - HODE_H - 11 - topp;
  const rad = hoyde / n;
  const stolpe = rad * 0.8;                // ~25 prosent luft: tettere enn standardens
                                           // 50 prosent, fordi 21 aldersgrupper leses som
                                           // én form og luften da bryter formen opp
  const midtV = halv, midtH = halv + navnBredde + gap;
  const sx = v => (v / aksMaks) * halv;

  let s = hode("Alder og kjønn", `Personer per femårsgruppe, 1. januar ${d.aarPyramide}`);

  // Støttelinjer står vinkelrett på liggende stolper
  for (let i = 1; i * t <= aksMaks; i++) {
    const dx = sx(i * t);
    s += `<path d="M${r1(midtV - dx)} ${topp}V${r1(topp + hoyde)}" stroke="${F.grid}" stroke-width="0.3"/>`;
    s += `<path d="M${r1(midtH + dx)} ${topp}V${r1(topp + hoyde)}" stroke="${F.grid}" stroke-width="0.3"/>`;
    const lab = tall(i * t);
    s += txt(midtV - dx, topp + hoyde + 5.4, lab, { size: T.akse, anchor: "middle", fill: F.ink2 });
    s += txt(midtH + dx, topp + hoyde + 5.4, lab, { size: T.akse, anchor: "middle", fill: F.ink2 });
  }

  for (let i = 0; i < n; i++) {
    const y = topp + hoyde - (i + 1) * rad + (rad - stolpe) / 2;
    const fra = i * steg;
    const navn = fra >= maksAlder ? `${maksAlder}+` : `${fra}–${fra + steg - 1}`;
    if (m[i]) s += `<rect x="${r1(midtV - sx(m[i]))}" y="${r1(y)}" width="${r1(sx(m[i]))}" height="${r1(stolpe)}" fill="${P.primar}"/>`;
    if (k[i]) s += `<rect x="${r1(midtH)}" y="${r1(y)}" width="${r1(sx(k[i]))}" height="${r1(stolpe)}" fill="${P.sekundar}"/>`;
    if (i % 2 === 0 || i === n - 1) {
      s += txt(midtV + navnBredde / 2 + gap / 2, y + stolpe * 0.82, navn,
        { size: T.etikett - 0.4, anchor: "middle", fill: F.ink2 });
    }
  }

  // Nullinjer og direkte merking i stedet for tegnforklaring
  s += `<path d="M${r1(midtV)} ${topp}V${r1(topp + hoyde)}" stroke="${F.zero}" stroke-width="0.5"/>`;
  s += `<path d="M${r1(midtH)} ${topp}V${r1(topp + hoyde)}" stroke="${F.zero}" stroke-width="0.5"/>`;
  s += txt(midtV - 1.6, 6, "Menn", { size: T.serie, weight: 700, anchor: "end", fill: P.primar });
  s += txt(midtH + 1.6, 6, "Kvinner", { size: T.serie, weight: 700, fill: P.sekundar });
  s += txt(0, topp + hoyde + 10.8, "personer", { size: T.aksenavn, fill: F.ink2 });
  return s;
}

/**
 * Folketall 1951–2026 som areal fra null. Serien er SSBs sammenslåtte
 * tidsserie for dagens kommuneinndeling, så sammenslåinger gir ikke brudd.
 */
export function folketall(d, b, P) {
  const { aar, verdier } = d.folketall;
  if (!verdier?.length) return "";
  const par = aar.map((a, i) => [a, verdier[i]]).filter(p => p[1] != null);
  if (par.length < 2) return "";
  const top = Math.max(...par.map(p => p[1]));
  const t = trinn(top, 3), aksMaks = Math.ceil(top / t) * t;
  const a0 = par[0][0], a1 = par[par.length - 1][0];

  // Serien kan starte senere enn 1951. Det skal stå hvorfor, ikke skjules ved
  // at aksen bare begynner et annet sted.
  const avkortet = a0 > aar[0];
  const harBrudd = (d.folketall.brudd || []).some(a => a > a0 && a <= a1);
  const fotnoter = (avkortet ? 1 : 0) + (harBrudd ? 1 : 0);
  // topp gir luft til det øverste aksetallet, som ellers havner oppi undertittelen
  const topp = 4.5;
  const venstre = 26, hoyde = b.h - HODE_H - 11 - fotnoter * 5 - topp, bredde = b.w - venstre - 2;
  const px = a => venstre + ((a - a0) / (a1 - a0)) * bredde;
  const py = v => topp + hoyde - (v / aksMaks) * hoyde;

  let s = hode("Folketall", `Bosatte 1. januar, ${a0}–${a1}`);

  for (let i = 0; i * t <= aksMaks; i++) {
    const y = py(i * t);
    s += `<path d="M${r1(venstre)} ${r1(y)}H${r1(b.w)}" stroke="${i ? F.grid : F.zero}" stroke-width="${i ? 0.3 : 0.5}"/>`;
    s += txt(venstre - 2.2, y + 1.4, tall(i * t), { size: T.akse, anchor: "end", fill: F.ink2 });
  }

  const linje = par.map(([a, v]) => `${r1(px(a))} ${r1(py(v))}`).join("L");
  s += `<path d="M${linje}L${r1(px(a1))} ${r1(topp + hoyde)}L${r1(px(a0))} ${r1(topp + hoyde)}Z" fill="${P.primar}" opacity="0.16"/>`;
  s += `<path d="M${linje}" fill="none" stroke="${P.primar}" stroke-width="1.1" stroke-linejoin="round"/>`;

  for (const a of [a0, 1975, 2000, a1]) {
    if (a > a0 && a < a1 && (a - a0) / (a1 - a0) < 0.06) continue;
    s += txt(px(a), topp + hoyde + 5.4, String(a),
      { size: T.akse, anchor: a === a0 ? "start" : a === a1 ? "end" : "middle", fill: F.ink2 });
  }

  // Brudd i serien: loddrett stiplet linje og årstall, slik standarden krever.
  // Bare brudd SSBs Klass bekrefter som grenseendring merkes — et hopp alene
  // kan være et ekte tall. Etnedal vokste 27 prosent i 2026 uten at noen
  // grense ble flyttet.
  const brudd = (d.folketall.brudd || []).filter(a => a > a0 && a <= a1);
  for (const a of brudd) {
    const x = px(a);
    s += `<path d="M${r1(x)} ${topp}V${r1(topp + hoyde)}" stroke="${F.ink2}" stroke-width="0.5" stroke-dasharray="2 1.6"/>`;
    s += txt(x + 1.4, topp + 3.4, String(a), { size: 3.6, fill: F.ink2 });
  }

  // Siste verdi merkes direkte
  const siste = par[par.length - 1];
  s += `<circle cx="${r1(px(siste[0]))}" cy="${r1(py(siste[1]))}" r="1.2" fill="${P.primar}"/>`;
  s += txt(b.w, py(siste[1]) - 3.4, tall(siste[1]), { size: T.serie, weight: 700, anchor: "end", fill: P.primar });
  s += txt(venstre, topp + hoyde + 10.8, "personer", { size: T.aksenavn, fill: F.ink2 });
  let fot = topp + hoyde + 16.5;
  if (harBrudd) {
    s += txt(0, fot, `Brudd ved ${brudd.join(" og ")}: kommunegrensene ble endret, ` +
      `så tall før og etter er ikke sammenlignbare.`, { size: 3.6, fill: F.ink2 });
    fot += 5;
  }
  if (avkortet) {
    s += txt(0, fot,
      `Tall før ${a0} finnes ikke: SSB bakdaterer ikke serien når en kommune er delt.`,
      { size: 3.6, fill: F.ink2 });
  }
  return s;
}

/** Delområder etter folketall, sorterte liggende stolper. */
export function omradegraf(d, b, P, maksRader = 12) {
  const liste = (d.omrader || []).filter(x => x.bosatte > 0).slice(0, maksRader);
  if (liste.length < 3) return "";
  const top = Math.max(...liste.map(x => x.bosatte));
  // Navnekolonnen måles mot det lengste navnet, ikke mot en fast andel.
  // «Fagernes - Kvitsandøyra» er 23 tegn og rant ut av en fast kolonne.
  const lengst = Math.max(...liste.map(x => x.navn.length));
  const navnStr = Math.min(T.etikett, Math.max(3.2, (b.w * 0.46) / (lengst * 0.54)));
  const navnBredde = Math.min(b.w * 0.5, lengst * navnStr * 0.54 + 3);
  const tallBredde = 19;
  const hoyde = b.h - HODE_H;
  // Tak på radhøyden: Nærøysund har fem delområder, og uten tak ble de fem
  // stolpene strødd utover hele boksen med 16 mm luft mellom. Grafen får
  // heller være lav enn gissen.
  const rad = Math.min(hoyde / liste.length, 11);
  const stolpe = Math.min(rad * 0.78, 7);
  const bredde = b.w - navnBredde - tallBredde;

  // Overskriften følger inndelingen kommunen faktisk har. Oslo, Bergen,
  // Stavanger og Trondheim har bydeler; resten har delområder.
  const tittel = d.inndeling === "bydel" ? "Bydeler" : "Delområder";
  let s = hode(tittel, "Bosatte per 250-metersrute, summert, 2025");
  liste.forEach((x, i) => {
    const y = i * rad + (rad - stolpe) / 2;
    const w = (x.bosatte / top) * bredde;
    s += `<rect x="${r1(navnBredde)}" y="${r1(y)}" width="${r1(Math.max(w, 0.4))}" height="${r1(stolpe)}" fill="${P.primar}"/>`;
    s += txt(navnBredde - 2.2, y + stolpe * 0.82, x.navn, { size: navnStr, anchor: "end" });
    s += txt(navnBredde + w + 2.2, y + stolpe * 0.82, tall(x.bosatte), { size: T.etikett, fill: F.ink2 });
  });
  s += `<path d="M${r1(navnBredde)} 0V${r1(liste.length * rad)}" stroke="${F.zero}" stroke-width="0.5"/>`;
  return s;
}

const RUTE_B = 17, RUTE_H = 5.5, RUTE_GAP = 1.8;

/**
 * Bredden tegnforklaringen trenger.
 *
 * Antall klasser varierer med kommunen — Larvik har fire bånd, Oslo seks — så
 * en fast bredde gir enten en halvtom hvit flate eller etiketter som skriver
 * oppå hverandre. Her regnes bredden av innholdet.
 */
export function forklaringBredde(n) {
  const ogOver = bredde("og over", T.forklaring);
  const sjo = bredde("sjø", T.forklaring);
  return n * (RUTE_B + RUTE_GAP) + ogOver + 10 + Math.max(RUTE_B, sjo) + 2;
}

/** Tegnforklaring for tetthetsflaten, med klassegrenser og sjøruten. */
export function tetthetsforklaring(terskler, b, P) {
  let s = txt(0, -2.2, "Bosatte per kvadratkilometer", { size: T.forklaringTittel, weight: 700 });
  const n = terskler.length;
  terskler.forEach((v, i) => {
    const x = i * (RUTE_B + RUTE_GAP);
    s += `<rect x="${r1(x)}" y="2.5" width="${RUTE_B}" height="${RUTE_H}" fill="${P.skala[i]}" stroke="${F.zero}" stroke-width="0.2"/>`;
    s += txt(x, 2.5 + RUTE_H + 5, tall(v), { size: T.forklaring, fill: F.ink2 });
  });
  // «og over» hører til øverste klasse og står rett etter den
  const etter = n * (RUTE_B + RUTE_GAP);
  s += txt(etter, 2.5 + RUTE_H + 5, "og over", { size: T.forklaring, fill: F.ink2 });
  // Sjøen forklares med, ellers må leseren gjette på den blå flaten
  const sx = etter + bredde("og over", T.forklaring) + 10;
  s += `<rect x="${r1(sx)}" y="2.5" width="${RUTE_B}" height="${RUTE_H}" fill="${F.sjo}" stroke="${F.sjoKant}" stroke-width="0.2"/>`;
  s += txt(sx, 2.5 + RUTE_H + 5, "sjø", { size: T.forklaring, fill: F.ink2 });
  return s;
}
