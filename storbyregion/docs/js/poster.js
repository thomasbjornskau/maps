// Bygger storbyregionplakaten som én SVG i millimeter, 500 × 520 mm.
//
// Formen følger SSBs egen «Oslo og omegn»: tittel øverst til venstre, kartet
// fyller arket, nøstet sirkellegende nede til høyre, kildelinje nederst.
//
// Fargen er sone, ikke folketall. Det er lett å tro at en koroplet må vise
// størrelse, men referanseplakaten gjør noe annet og bedre: den farger
// konsentrisk utover fra sentrum, så Nittedal med 26 000 er oransje mens
// Fredrikstad med 84 000 er blek. Fargen sier hvor langt unna byen kommunen
// ligger. Størrelsen står i stedet som tall ved navnet.
//
// Sonen er kjøretid på veinettet: under 30 minutter, 30-60, 60-90 og over.
// Samme trinn på alle ti plakatene, så de kan leses mot hverandre. Da hviler
// både avgrensningen og fargen på samme målestokk.

export const ARK = { b: 500, h: 520, marg: 26 };
const FOT = 20;
const SKRIFT = "'Open Sans','Segoe UI',system-ui,-apple-system,sans-serif";

// ColorBrewer YlOrRd. Sone 0 er senteret, så utover.
export const SONEFARGE = ["#f03b20", "#fd8d3c", "#feb24c", "#fed976", "#ffffb2"];
export const F = {
  ink: "#1a1a1a", ink2: "#4a4a4a", merke: "#7a93a8",
  sjo: "#b5d5e8", kant: "#ffffff", land: "#f2f2f0",
};

const r1 = v => Math.round(v * 10) / 10;
const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const nf = new Intl.NumberFormat("nb-NO");
const BRED = 0.52;
const bredde = (s, str) => String(s).length * str * BRED;

/** Folketall i tusen med én desimal, som på referanseplakaten: 724,3 */
const tusen = v => (v / 1000).toLocaleString("nb-NO", {
  minimumFractionDigits: 1, maximumFractionDigits: 1,
});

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
 * Tekst med hvit glorie, skrevet som to elementer i stedet for paint-order.
 * paint-order støttes ikke av alle PDF-omformere og trykkeri-RIP-er.
 */
function medGlorie(attr, innhold, farge, tykkelse = 1.6) {
  return `<text ${attr} fill="none" stroke="#ffffff" stroke-width="${tykkelse}" ` +
    `stroke-linejoin="round">${innhold}</text>` +
    `<text ${attr} fill="${farge}">${innhold}</text>`;
}

/**
 * Nøstet sirkellegende: ett belte per sone, med folkemengden i hvert.
 *
 * Nøstingen speiler kartet — senteret innerst, beltene utover — og summen av
 * tallene er hele regionen. Sirklene er ikke arealproporsjonale med tallene,
 * og skal ikke leses som det; de er en snittegning av kartet. Derfor står
 * tallet skrevet ved hvert belte i stedet for å måtte leses av størrelsen.
 */
export function legendeBoks(x, y) {
  const R = 30;
  return { x: x - R - 6, y: y - R - 16, w: 2 * R + 78, h: 2 * R + 34 };
}

function legende(d, x, y) {
  const grenser = d.soner;
  const soner = Object.keys(d.folketallPerSone).map(Number).sort((a, b) => a - b);
  const R = 30, dr = R / soner.length;
  let s = `<rect x="${r1(x - R - 6)}" y="${r1(y - R - 16)}" width="${r1(2 * R + 78)}" ` +
    `height="${r1(2 * R + 34)}" fill="#ffffff" opacity="0.9"/>`;
  s += `<text x="${r1(x - R)}" y="${r1(y - R - 8)}" font-size="7" font-weight="600" fill="${F.ink}">Folkemengde per belte, 1.1.2026</text>`;
  // Ytterst først, så de indre tegnes oppå
  [...soner].reverse().forEach((sone, i) => {
    const rad = R - i * dr;
    s += `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(rad)}" fill="${SONEFARGE[Math.min(sone, SONEFARGE.length - 1)]}" stroke="#ffffff" stroke-width="0.5"/>`;
  });
  // Tallene vifter utover fra beltene sine, ellers ligger de oppå hverandre
  const linjeH = 12.4;
  const topp = y - ((soner.length - 1) / 2) * linjeH;
  // Ytterste belte øverst, som på referanseplakaten — da krysser ikke
  // ledelinjene hverandre.
  [...soner].reverse().forEach((sone, i) => {
    const rad = R - i * dr;
    const fra = y - rad + dr / 2;
    const til = topp + i * linjeH;
    s += `<path d="M${r1(x)} ${r1(fra)}L${r1(x + R + 6)} ${r1(til)}H${r1(x + R + 13)}" ` +
      `fill="none" stroke="${F.ink2}" stroke-width="0.3" stroke-dasharray="1.3 1.3"/>`;
    // Beltet navngis, ellers må leseren gjette hva tallet gjelder
    const merke = sone === 0 ? "senteret"
      : sone === 1 ? `under ${grenser[0]} min`
      : sone <= grenser.length ? `${grenser[sone - 2]}–${grenser[sone - 1]} min`
      : `over ${grenser[grenser.length - 1]} min`;
    s += `<text x="${r1(x + R + 15)}" y="${r1(til + 1)}" font-size="6.6" fill="${F.ink}">${tusen(d.folketallPerSone[sone])}</text>`;
    s += `<text x="${r1(x + R + 15)}" y="${r1(til + 7)}" font-size="5" fill="${F.ink2}">${merke}</text>`;
  });
  return s;
}

// Typografien er målt av SSBs egen «Oslo og omegn», omregnet til arkets
// millimeter. Luften er ikke pynt: det er den som skiller tittelfeltet fra
// kartet uten at det trengs en ramme.
const T = {
  tittel: 24,          // versalhøyden på referansen er 17,3 mm
  tittel1: 40,         // grunnlinje, fra arkets overkant
  tittel2: 62,
  brod: 7.6,
  brodStart: 84,       // grunnlinje for første brødtekstlinje
  linje: 11.2,
  avsnitt: 29.9,       // fra siste linje i et avsnitt til første i neste
  luftHoyre: 20,       // hvitt felt utover den lengste linjen
  luftUnder: 22,       // hvitt felt under siste linje
};

/** Brødteksten som avsnitt. Målt før den tegnes, så feltet bak kan passe. */
function brodtekstAvsnitt(d) {
  const n = d.kommuner.length - 1;
  // Folketallet skrives i millioner når det er over én, ellers i hele tall
  const mengde = d.folketall >= 1e6
    ? `${(d.folketall / 1e6).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} millioner innbyggere,`
    : `${nf.format(d.folketall)} innbyggere,`;
  return [
    // Regelen står på plakaten. Terskelen er ikke den samme overalt — i nord
    // ligger omlandet lenger unna — og da må hver plakat si sin egen.
    [`Kartet viser ${d.senternavn} og de ${nf.format(n)}`,
     `kommunene som ligger under ${Math.round(d.terskelMin)} minutter`,
     "med bil fra byen."],
    ["I disse kommunene bor det",
     mengde,
     `dvs. ${d.andelAvNorge.toLocaleString("nb-NO")} prosent av Norges`,
     "befolkning."],
  ];
}

/** Grunnlinjen til hver brødtekstlinje, med ekstra luft mellom avsnittene. */
function brodtekstLinjer(d) {
  const ut = [];
  let y = T.brodStart;
  for (const avsnitt of brodtekstAvsnitt(d)) {
    for (const l of avsnitt) {
      ut.push({ tekst: l, y });
      y += T.linje;
    }
    y += T.avsnitt - T.linje;
  }
  return ut;
}

export function byggPlakat(d, valg = {}) {
  const visNavn = valg.navn ?? true;
  const visTall = valg.tall ?? true;
  const visMerker = valg.merker ?? true;

  // Kartet skaleres til LANDET, ikke til arkrektangelet. Rektangelet har
  // slakk så sjøen rekker ut til kanten; skalerte vi til det, ville regionen
  // krympe inn mot midten med tomt hav rundt.
  const [lx0, ly0, lx1, ly1] = d.landbbox;
  const bw = lx1 - lx0, bh = ly1 - ly0;
  const omr = { x: ARK.marg, y: ARK.marg, b: ARK.b - 2 * ARK.marg, h: ARK.h - 2 * ARK.marg - FOT };
  const s = Math.min(omr.b / bw, omr.h / bh);
  // Kartet skyves mot høyre og ned i den slakken som finnes, i stedet for å
  // sentreres. Da blir hjørnet til tittelen og brødteksten fritt uten at
  // kartet må krympes. Er det ingen slakk, finnes det en hvit bunn under
  // teksten som reserve.
  const offX = omr.x + (omr.b - bw * s) * 0.95;
  const offY = omr.y + (omr.h - bh * s) * 0.85;
  const pt = ([x, y]) => [offX + (x - lx0) * s, offY + (ly1 - y) * s];

  const id = `sr${d.senter}`;
  let ut = `<svg xmlns="http://www.w3.org/2000/svg" width="${ARK.b}mm" height="${ARK.h}mm" ` +
    `viewBox="0 0 ${ARK.b} ${ARK.h}" font-family="${SKRIFT}">`;
  ut += `<title>${esc(d.tittel)}</title>`;
  ut += `<defs><clipPath id="${id}a"><rect x="0" y="0" width="${ARK.b}" height="${ARK.h - FOT}"/></clipPath></defs>`;
  ut += `<rect width="${ARK.b}" height="${ARK.h}" fill="#ffffff"/>`;

  // Sjø under alt. Regnet som Kartverkets kommuneflater minus kystklippet
  // land, så naboland forblir hvitt i stedet for å bli malt om til hav.
  if (d.sjo?.length) {
    ut += `<g clip-path="url(#${id}a)"><path d="${d.sjo.map(r => ringTilSti(r, pt)).join(" ")}" ` +
      `fill="${F.sjo}" fill-rule="evenodd"/></g>`;
  }

  // Kommuneflatene, farget etter sone, med hvite grenser imellom
  ut += `<g clip-path="url(#${id}a)" stroke="${F.kant}" stroke-width="0.7" stroke-linejoin="round">`;
  for (const k of d.kommuner) {
    const farge = SONEFARGE[Math.min(k.sone, SONEFARGE.length - 1)];
    ut += `<path d="${k.ring.map(r => ringTilSti(r, pt)).join(" ")}" fill="${farge}" fill-rule="evenodd"/>`;
  }
  ut += `</g>`;

  // Navn, og folketall for senteret og den innerste sonen — som på
  // referanseplakaten, der tallet står der tilknytningen er sterkest.
  const legX = ARK.b - ARK.marg - 62, legY = ARK.h - FOT - 48;
  const lb = legendeBoks(legX, legY);
  // Tittelfeltet måles av teksten, ikke satt til en fast kvadrant. Hel hvit:
  // en halvgjennomsiktig flate over sjøen leser som en boks man har glemt å
  // fjerne, mens en hel hvit leser som et felt noen har valgt.
  const tittelLinjer = d.tittel.split(" og ");
  const brod = brodtekstLinjer(d);
  const tb = {
    x: 0, y: 0,
    w: ARK.marg + Math.max(bredde(tittelLinjer[0].toUpperCase(), T.tittel) * 1.1,
      bredde("og " + (tittelLinjer[1] || "omegn"), T.tittel) * 1.1,
      ...brod.map(l => bredde(l.tekst, T.brod))) + T.luftHoyre,
    h: brod[brod.length - 1].y + T.luftUnder,
  };
  // Tittelblokka og legenden er opptatt plass; navnene må styre unna begge,
  // ellers blir de skåret av de hvite bunnene som tegnes oppå dem.
  // Litt klaring rundt de opptatte feltene: et navn som så vidt stikker
  // utenfor kanten blir skrapet av, og ser ut som en feil.
  const KLARING = 4;
  const opptatt = [lb, tb].map(t => ({
    x: t.x - KLARING, y: t.y - KLARING, w: t.w + 2 * KLARING, h: t.h + 2 * KLARING,
  }));
  const satt = [];
  if (visNavn) {
    const sortert = [...d.kommuner].sort((a, b) => b.folketall - a.folketall);
    for (const k of sortert) {
      const [x0, y0] = pt([k.x, k.y]);
      const erSenter = k.sone === 0;
      const str = erSenter ? 10 : 7.4;
      const medTall = visTall && k.sone <= 1;
      const b = Math.max(bredde(k.navn, str), medTall ? bredde(tusen(k.folketall), str) : 0) + 2;
      const h = medTall ? str * 2.1 : str * 1.1;
      // Dra navnet innenfor arket. Uten dette blir et navn ute i kanten
      // skåret av papirkanten, og et halvt ord ser ut som en feil.
      // Flyttingen er noen millimeter, så navnet blir værende på sin egen
      // flate; blir det dratt lenger enn det, droppes det i stedet.
      const x = Math.min(Math.max(x0, ARK.marg + b / 2), ARK.b - ARK.marg - b / 2);
      const y = Math.min(Math.max(y0, ARK.marg + str), ARK.h - FOT - ARK.marg);
      if (Math.abs(x - x0) > b / 2 || Math.abs(y - y0) > h) continue;
      if (opptatt.some(t => x - b / 2 < t.x + t.w && x + b / 2 > t.x &&
        y - h < t.y + t.h && y + h > t.y)) continue;
      if (satt.some(t => Math.abs(t.x - x) < (t.b + b) / 2 && Math.abs(t.y - y) < (t.h + h) / 2)) continue;
      satt.push({ x, y, b, h });
      const a1 = `x="${r1(x)}" y="${r1(y)}" font-size="${str}" text-anchor="middle" font-weight="${erSenter ? 600 : 400}"`;
      ut += medGlorie(a1, esc(k.navn), F.ink, erSenter ? 2 : 1.5);
      if (medTall) {
        const a2 = `x="${r1(x)}" y="${r1(y + str * 1.05)}" font-size="${str}" text-anchor="middle" font-weight="${erSenter ? 600 : 400}"`;
        ut += medGlorie(a2, tusen(k.folketall), F.ink, erSenter ? 2 : 1.5);
      }
    }
  }

  // Reisetidsmerker i kanten, én per korridor ut fra byen
  if (visMerker) {
    for (const m of (d.tidsmerker || [])) {
      const x = ARK.b * m.x, y = ARK.h * m.y;
      ut += `<text x="${r1(x)}" y="${r1(y)}" font-size="5.4" fill="${F.merke}">${esc(d.senternavn)}–${esc(m.til)}</text>`;
      ut += `<text x="${r1(x)}" y="${r1(y + 5)}" font-size="5.4" fill="${F.merke}">${esc(m.tid)}</text>`;
    }
  }

  // Tittel og brødtekst øverst til venstre, oppå kartet
  ut += `<rect x="${r1(tb.x)}" y="${r1(tb.y)}" width="${r1(tb.w)}" height="${r1(tb.h)}" fill="#ffffff"/>`;
  const tx = ARK.marg;
  const deler = d.tittel.split(" og ");
  ut += `<text x="${tx}" y="${T.tittel1}" font-size="${T.tittel}" font-weight="300" letter-spacing="0.4" fill="${F.ink}">${esc(deler[0].toUpperCase())}</text>`;
  ut += `<text x="${tx}" y="${T.tittel2}" font-size="${T.tittel}" font-weight="300" letter-spacing="0.4" fill="${F.ink}">og ${esc(deler[1] || "omegn")}</text>`;

  for (const l of brod) {
    ut += `<text x="${tx}" y="${r1(l.y)}" font-size="${T.brod}" fill="${F.ink}">${esc(l.tekst)}</text>`;
  }

  ut += legende(d, legX, legY);

  ut += `<text x="${tx}" y="${r1(ARK.h - ARK.marg + 2)}" font-size="9" font-weight="600" fill="${F.ink}">www.ssb.no</text>`;
  ut += `<text x="${r1(ARK.b - ARK.marg)}" y="${r1(ARK.h - ARK.marg + 2)}" font-size="4.4" text-anchor="end" fill="${F.ink2}">` +
    `Kilde: SSB, folkemengde 1.1.2026 og pendlingsstrømmer 2025 (tabell 03321). Kart: Kartverket. Kjøretid: OSRM på OpenStreetMap.</text>`;
  ut += `</svg>`;
  return { svg: ut, maalestokk: s };
}
