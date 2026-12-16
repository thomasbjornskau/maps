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
/** Flateinnhold med skolisseformelen, i arkets millimeter. */
function ringAreal(ring, pt) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const p1 = pt(ring[j]), p2 = pt(ring[i]);
    a += p1[0] * p2[1] - p2[0] * p1[1];
  }
  return Math.abs(a) / 2;
}

/** Korteste avstand fra punktet til ringens kant. */
function avstandTilKant(ring, pt, x, y) {
  let min = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = pt(ring[j]), [bx, by] = pt(ring[i]);
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    const qx = ax + t * dx - x, qy = ay + t * dy - y;
    min = Math.min(min, Math.sqrt(qx * qx + qy * qy));
  }
  return min;
}

/**
 * Hvor navnet hører hjemme: det punktet på kommunens STØRSTE landmasse som
 * ligger lengst fra kanten.
 *
 * Befolkningstyngdepunktet er riktig til å måle avstand med, men feil til å
 * sette navn etter. Stavanger strekker seg nordover gjennom Rennesøy og
 * Finnøy, og tyngdepunktet havner da ute i sjøen mellom øyene — navnet sto
 * oppe blant holmene i stedet for på byen. Et navn skal ligge på flata si.
 *
 * Grovt rutenett først, så en finere runde rundt den beste ruta. Det er
 * billigere enn å lete tett over hele flata, og nøyaktig nok: navnet skal
 * ligge godt innenfor, ikke på millimeteren.
 */
function ankerPunkt(k, pt) {
  let storst = null, storstA = -1;
  for (const ring of k.ring) {
    if (ring.length < 3) continue;
    const a = ringAreal(ring, pt);
    if (a > storstA) { storstA = a; storst = ring; }
  }
  if (!storst) return null;
  const pkt = storst.map(pt);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pkt) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  let best = null, bestD = -1;
  const let_ = (fx0, fy0, fx1, fy1, n) => {
    for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) {
      const x = fx0 + (fx1 - fx0) * i / n, y = fy0 + (fy1 - fy0) * j / n;
      if (!iKommune(k, pt, x, y)) continue;
      const dist = avstandTilKant(storst, pt, x, y);
      if (dist > bestD) { bestD = dist; best = [x, y]; }
    }
  };
  let_(x0, y0, x1, y1, 12);
  if (!best) return null;
  const r = Math.max((x1 - x0), (y1 - y0)) / 12;
  let_(best[0] - r, best[1] - r, best[0] + r, best[1] + r, 6);
  return best;
}

/** Er punktet inne i kommunen? Partallsregelen over alle ringene dens. */
function iKommune(k, pt, x, y) {
  let inne = false;
  for (const ring of k.ring) {
    if (ring.length < 2) continue;
    let forrige = pt(ring[ring.length - 1]);
    for (const rå of ring) {
      const pkt = pt(rå);
      if ((pkt[1] > y) !== (forrige[1] > y) &&
        x < (forrige[0] - pkt[0]) * (y - pkt[1]) / (forrige[1] - pkt[1]) + pkt[0]) inne = !inne;
      forrige = pkt;
    }
  }
  return inne;
}

// Tekstspalten er smal med vilje. På referanseplakaten er den rundt 23 tegn
// bred, og det er ikke en tilfeldighet: alt som blir bredere her, blir borte
// fra kartet. Blokka la beslag på 196 × 192 mm før den ble strammet inn —
// nesten fire tideler av arket i begge retninger — og det var kartet som
// betalte.
const T = {
  tittel: 24,          // versalhøyden på referansen er 17,3 mm
  tittelMin: 15,       // lange bynavn får mindre skrift framfor bredere felt
  tittel1: 40,         // grunnlinje, fra arkets overkant
  tittel2: 62,
  brod: 7.6,
  brodStart: 84,       // grunnlinje for første brødtekstlinje
  linje: 11.2,
  avsnitt: 21,         // fra siste linje i et avsnitt til første i neste
  regel: 5.4,          // linjen i foten som sier terskelen
  spalte: 100,         // største tekstbredde; referansen ligger rundt her
  luftHoyre: 14,       // hvitt felt utover den lengste linjen
  luftUnder: 15,       // hvitt felt under siste linje
};

/** Tittelskrift som holder bynavnet innenfor spalten. KRISTIANSAND er lang. */
function tittelStr(tittel) {
  const ord = [tittel.split(" og ")[0].toUpperCase(), "og " + (tittel.split(" og ")[1] || "omegn")];
  const lengst = Math.max(...ord.map(o => o.length));
  return Math.max(T.tittelMin, Math.min(T.tittel, (T.spalte + 18) / (lengst * BRED * 1.1)));
}

/** Bryter en setning på ordgrenser innenfor spaltebredden. */
function bryt(tekst, str, bredde_ = T.spalte) {
  const ut = [];
  let linje = "";
  for (const ord of String(tekst).split(" ")) {
    const kandidat = linje ? linje + " " + ord : ord;
    if (linje && bredde(kandidat, str) > bredde_) { ut.push(linje); linje = ord; }
    else linje = kandidat;
  }
  if (linje) ut.push(linje);
  return ut;
}

/** Brødteksten som avsnitt. Målt før den tegnes, så feltet bak kan passe. */
function brodtekstAvsnitt(d) {
  const n = d.kommuner.length - 1;
  // Folketallet skrives i millioner når det er over én, ellers i hele tall
  const mengde = d.folketall >= 1e6
    ? `${(d.folketall / 1e6).toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} millioner innbyggere,`
    : `${nf.format(d.folketall)} innbyggere,`;
  return [
    { str: T.brod, linjer: bryt(`Kartet viser ${d.senternavn} og de ${nf.format(n)} kommunene som omkranser byen.`, T.brod) },
    { str: T.brod, linjer: ["I disse kommunene bor det", mengde,
      ...bryt(`dvs. ${d.andelAvNorge.toLocaleString("nb-NO")} prosent av Norges befolkning.`, T.brod)] },
  ];
}

/** Grunnlinjen til hver brødtekstlinje, med ekstra luft mellom avsnittene. */
function brodtekstLinjer(d) {
  const ut = [];
  let y = T.brodStart;
  for (const avsnitt of brodtekstAvsnitt(d)) {
    const h = avsnitt.str * 1.47;
    for (const l of avsnitt.linjer) {
      ut.push({ tekst: l, y, str: avsnitt.str, grå: !!avsnitt.grå });
      y += h;
    }
    y += T.avsnitt - h;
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

  // Tittelfeltet måles før kartet plasseres, for det er feltet kartet skal
  // styre unna. Hel hvit bunn: en halvgjennomsiktig flate over sjøen leser
  // som en boks man har glemt å fjerne, en hel hvit som et felt noen har valgt.
  const tittelLinjer = d.tittel.split(" og ");
  const tStr = tittelStr(d.tittel);
  const brod = brodtekstLinjer(d);
  const tb = {
    x: 0, y: 0,
    w: ARK.marg + Math.max(bredde(tittelLinjer[0].toUpperCase(), tStr) * 1.1,
      bredde("og " + (tittelLinjer[1] || "omegn"), tStr) * 1.1,
      ...brod.map(l => bredde(l.tekst, l.str))) + T.luftHoyre,
    h: brod[brod.length - 1].y + T.luftUnder,
  };

  // Kartet skal være så stort som mulig OG la tittelen stå fri. De to kravene
  // trekker hver sin vei, så plasseringen løses i stedet for å gjettes.
  //
  // Nøkkelen er en trapp bygd av landets egne punkter: for hver høyde ned fra
  // toppen, hvor langt til venstre rekker landet? Trappa bygges én gang, og
  // da kan spørsmålet «klarer kartet tittelen ved denne målestokken og denne
  // plasseringen?» besvares med et oppslag i stedet for å gå gjennom hele
  // kysten på nytt for hvert forsøk.
  const pkt = [];
  for (const k of d.kommuner) for (const ring of k.ring) for (const [x, y] of ring) {
    pkt.push([ly1 - y, x - lx0]);           // [ned fra toppen, inn fra venstre]
  }
  pkt.sort((a, b) => a[0] - b[0]);
  const trappV = new Float64Array(pkt.length);
  const trappU = new Float64Array(pkt.length);
  let lavest = Infinity;
  for (let i = 0; i < pkt.length; i++) {
    lavest = Math.min(lavest, pkt[i][1]);
    trappV[i] = pkt[i][0];
    trappU[i] = lavest;                     // minste innrykk ned til denne høyden
  }
  /** Hvor langt inn fra venstre rekker landet, i de øverste V millimeterne? */
  const innrykk = V => {
    if (!pkt.length || V <= trappV[0]) return Infinity;   // landet når ikke opp
    let lo = 0, hi = trappV.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (trappV[m] <= V) lo = m; else hi = m - 1; }
    return trappU[lo];
  };

  // Tittelfeltet med litt klaring. Et navn eller en kyststripe som så vidt
  // stikker innunder feltet ser ut som en feil, ikke som en knapp beslutning.
  const KLAR = 5;
  const sperre = { b: tb.w + KLAR, h: tb.h + KLAR };

  // Største målestokk som går opp. Full størrelse først, så nedover i små
  // steg — ett steg er under en prosent, så kartet krymper aldri mer enn det
  // tittelen faktisk krever.
  const sMaks = Math.min(omr.b / bw, omr.h / bh);
  let s = sMaks, offX = omr.x, offY = omr.y;
  for (let i = 0; i <= 40; i++) {
    const prøv = sMaks * (1 - i * 0.0075);
    const slakkX = omr.b - bw * prøv, slakkY = omr.h - bh * prøv;
    let best = null;
    // Først den plasseringen vi helst vil ha, så stadig lenger ned
    for (const by of [0.85, 0.9, 0.95, 1.0]) {
      const y = omr.y + slakkY * by;
      const V = (sperre.h - y) / prøv;
      // Hvor langt til høyre må kartet skyves for at landet skal gå klar?
      const kreverX = V <= 0 ? -Infinity : sperre.b - prøv * innrykk(V);
      const x = Math.max(omr.x + slakkX * 0.95, kreverX);
      if (x <= omr.x + slakkX + 0.01) { best = { x, y }; break; }
    }
    if (best) { s = prøv; offX = best.x; offY = best.y; break; }
  }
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
  ut += `<!--STREKER-->`;

  // Navn, og folketall for senteret og den innerste sonen — som på
  // referanseplakaten, der tallet står der tilknytningen er sterkest.
  const legX = ARK.b - ARK.marg - 62, legY = ARK.h - FOT - 48;
  const lb = legendeBoks(legX, legY);
  // Tittelblokka og legenden er opptatt plass; navnene må styre unna begge,
  // ellers blir de skåret av de hvite bunnene som tegnes oppå dem.
  const KLARING = 4;
  const opptatt = [lb, tb].map(t => ({
    x: t.x - KLARING, y: t.y - KLARING, w: t.w + 2 * KLARING, h: t.h + 2 * KLARING,
  }));

  // Hvert navn skal fram. Et kart der åtte av 45 kommuner står unavngitt er
  // ikke et kart leseren kan bruke, så navnet får tre forsøk i tur:
  //
  //   1. Befolkningstyngdepunktet, der navnet helst skal stå.
  //   2. Andre punkter inne i SAMME kommune, i ring utover. Kravet om at
  //      punktet er inne i kommunen er det som gjør flyttingen ærlig — et
  //      navn som sklir over på naboflata peker på feil kommune.
  //   3. Fritt punkt utenfor, med hårtynn henvisningsstrek tilbake. Det er
  //      løsningen for småkommuner som Giske og Randaberg, der flata rett
  //      og slett er mindre enn ordet.
  //
  // Senteret settes først og vikes aldri for noen; det er plakatens emne.
  if (visNavn) {
    const satt = [];
    const streker = [];
    // Etikettens faktiske rektangel. Teksten er ikke sentrert om grunnlinjen
    // — den henger under den, og et folketall henger under igjen. Regnet som
    // sentrert ble overlapp målt for lavt, og navnene la seg oppå hverandre
    // i Oslos kjerne selv om testen sa at det var klart.
    const LUFTEN = 0.8;
    const boks = (x, y, b, str, medTall) => ({
      x: x - b / 2 - LUFTEN, y: y - str * 0.78 - LUFTEN,
      w: b + 2 * LUFTEN, h: str * (medTall ? 2.1 : 1.05) + 2 * LUFTEN,
    });
    const krasj = (a, t) => a.x < t.x + t.w && a.x + a.w > t.x && a.y < t.y + t.h && a.y + a.h > t.y;
    const ledig = (x, y, b, str, medTall) => {
      const a = boks(x, y, b, str, medTall);
      return a.x >= ARK.marg - 3 && a.x + a.w <= ARK.b - ARK.marg + 3 &&
        a.y >= ARK.marg - 3 && a.y + a.h <= ARK.h - FOT - ARK.marg + 3 &&
        !opptatt.some(t => krasj(a, t)) && !satt.some(t => krasj(a, t));
    };

    const sortert = [...d.kommuner].sort((a, b) =>
      (a.sone === 0 ? -1 : b.sone === 0 ? 1 : 0) || b.folketall - a.folketall);

    for (const k of sortert) {
      // Navnet settes etter flata, ikke etter tyngdepunktet. Faller
      // tyngdepunktet utenfor — som i Stavangers øyrike — brukes største
      // landmasse i stedet.
      const tyngde = pt([k.x, k.y]);
      const [x0, y0] = iKommune(k, pt, tyngde[0], tyngde[1]) ? tyngde : (ankerPunkt(k, pt) ?? tyngde);
      const erSenter = k.sone === 0;
      const medTall = visTall && k.sone <= 1;
      // Små flater får mindre skrift før de får strek. En halv punktstørrelse
      // ned er rimeligere enn en strek tvers over kartet.
      for (const str of erSenter ? [10] : [7.4, 6.4, 5.6]) {
        const b = Math.max(bredde(k.navn, str), medTall ? bredde(tusen(k.folketall), str) : 0) + 2;
        let plass = null;

        if (ledig(x0, y0, b, str, medTall) && iKommune(k, pt, x0, y0)) {
          plass = { x: x0, y: y0 };
        } else {
          // Ring utover, åtte retninger, til og med 18 mm fra ankeret
          ute: for (const r of [4, 7, 10, 14, 18]) {
            for (let i = 0; i < 8; i++) {
              const v = i * Math.PI / 4;
              const x = x0 + Math.cos(v) * r, y = y0 + Math.sin(v) * r * 0.7;
              if (iKommune(k, pt, x, y) && ledig(x, y, b, str, medTall)) { plass = { x, y }; break ute; }
            }
          }
        }
        if (plass) {
          satt.push(boks(plass.x, plass.y, b, str, medTall));
          tegn(k, plass.x, plass.y, str, erSenter, medTall);
          break;
        }
        // Siste skriftstørrelse: ut av flata, med strek tilbake til den
        if (str === 5.6) {
          const b2 = bredde(k.navn, 5.6) + 2;
          ute2: for (const r of [22, 28, 34, 42, 52, 64]) {
            for (let i = 0; i < 12; i++) {
              const v = i * Math.PI / 6;
              const x = x0 + Math.cos(v) * r, y = y0 + Math.sin(v) * r * 0.7;
              if (!ledig(x, y, b2, 5.6, false)) continue;
              satt.push(boks(x, y, b2, 5.6, false));
              streker.push([x0, y0, x - Math.cos(v) * 2.5, y - Math.sin(v) * 2.0]);
              tegn(k, x, y, 5.6, false, false);
              break ute2;
            }
          }
        }
      }
    }
    // Strekene legges under navnene, men over flatene
    if (streker.length) {
      ut = ut.replace("<!--STREKER-->", streker.map(([ax, ay, bx, by]) =>
        `<line x1="${r1(ax)}" y1="${r1(ay)}" x2="${r1(bx)}" y2="${r1(by)}" ` +
        `stroke="${F.ink2}" stroke-width="0.3" opacity="0.65"/>`).join(""));
    }
  }

  function tegn(k, x, y, str, erSenter, medTall) {
    const a1 = `x="${r1(x)}" y="${r1(y)}" font-size="${str}" text-anchor="middle" font-weight="${erSenter ? 600 : 400}"`;
    ut += medGlorie(a1, esc(k.navn), F.ink, erSenter ? 2 : 1.5);
    if (medTall) {
      const a2 = `x="${r1(x)}" y="${r1(y + str * 1.05)}" font-size="${str}" text-anchor="middle" font-weight="${erSenter ? 600 : 400}"`;
      ut += medGlorie(a2, tusen(k.folketall), F.ink, erSenter ? 2 : 1.5);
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
  ut += `<text x="${tx}" y="${T.tittel1}" font-size="${r1(tStr)}" font-weight="300" letter-spacing="0.4" fill="${F.ink}">${esc(deler[0].toUpperCase())}</text>`;
  ut += `<text x="${tx}" y="${T.tittel2}" font-size="${r1(tStr)}" font-weight="300" letter-spacing="0.4" fill="${F.ink}">og ${esc(deler[1] || "omegn")}</text>`;

  for (const l of brod) {
    ut += `<text x="${tx}" y="${r1(l.y)}" font-size="${r1(l.str)}" fill="${l.grå ? F.ink2 : F.ink}">${esc(l.tekst)}</text>`;
  }

  ut += legende(d, legX, legY);

  ut += `<text x="${tx}" y="${r1(ARK.h - ARK.marg + 2)}" font-size="9" font-weight="600" fill="${F.ink}">www.ssb.no</text>`;
  // Regelen står i foten, ikke i tittelblokka. Terskelen er ikke den samme
  // overalt — i nord ligger omlandet lenger unna — så hver plakat må si sin
  // egen; men den hører hjemme sammen med kilde og metode, ikke oppe i
  // ingressen der den stjeler kartplass.
  ut += `<text x="${tx}" y="${r1(ARK.h - ARK.marg - 9)}" font-size="${T.regel}" fill="${F.ink2}">` +
    `Omegn er her kommunene som ligger under ${Math.round(d.terskelMin)} minutter med bil fra ${esc(d.senternavn)}.</text>`;
  ut += `<text x="${r1(ARK.b - ARK.marg)}" y="${r1(ARK.h - ARK.marg + 2)}" font-size="4.4" text-anchor="end" fill="${F.ink2}">` +
    `Kilde: SSB, folkemengde 1.1.2026 og pendlingsstrømmer 2025 (tabell 03321). Kart: Kartverket. Kjøretid: OSRM på OpenStreetMap.</text>`;
  ut += `</svg>`;
  return { svg: ut, maalestokk: s };
}
