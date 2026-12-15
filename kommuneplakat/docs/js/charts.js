// Smågrafer til plakaten, tegnet som SVG-strenger i millimeter.
// Følger SSB-diagramstandarden: stolper fra null, rette hjørner, støttelinjer
// #d9dfe0, nullinje #a9b5b7, enhet over aksen, norsk tallformat.

export const F = {
  ink: "#274246", ink2: "#5e787a", grid: "#d9dfe0", zero: "#a9b5b7",
  gronn: "#00824d", gronnFlate: "#339b71", bla: "#3face6",
  // SSBs sekvensielle grønn, 7 trinn — de seks første brukes som kartklasser
  skala: ["#cff1d0", "#9ed7a5", "#75ba86", "#499e69", "#00824d", "#066049"],
};

const nf = new Intl.NumberFormat("nb-NO");
export const tall = v => (v == null ? "–" : nf.format(Math.round(v)));
const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const r1 = v => Math.round(v * 10) / 10;

function txt(x, y, s, o = {}) {
  const a = [`x="${r1(x)}"`, `y="${r1(y)}"`, `font-size="${o.size ?? 3.4}"`,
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

/** Overskrift + undertittel som hver graf deler. */
function hode(b, tittel, under) {
  return txt(0, -5.5, tittel, { size: 4.6, weight: 700 }) +
    (under ? txt(0, -1.2, under, { size: 3.1, fill: F.ink2 }) : "");
}

/**
 * Befolkningspyramide. Menn til venstre, kvinner til høyre, begge fra null.
 * Aldersgruppene er 5-årige; siste gruppe er «100 år og over».
 */
export function pyramide(d, b) {
  const { m, k, steg, maks: maksAlder } = d.pyramide;
  if (!m?.length) return "";
  const n = m.length;
  const top = Math.max(...m, ...k) || 1;
  const t = trinn(top, 2), aksMaks = Math.ceil(top / t) * t;

  const navnBredde = 13, gap = 3.2;
  const halv = (b.w - navnBredde - gap) / 2;
  const topp = 5;                          // rom til «Menn»/«Kvinner» i flaten
  const hoyde = b.h - 12 - topp;
  const rad = hoyde / n;
  const stolpe = rad * 0.62;              // ~50 prosent luft mellom stolpene
  const midtV = halv, midtH = halv + navnBredde + gap;
  const sx = v => (v / aksMaks) * halv;

  let s = hode(b, "Alder og kjønn", `Personer per femårsgruppe, 1. januar ${d.aarPyramide}`);

  // Støttelinjer står vinkelrett på liggende stolper
  for (let i = 1; i * t <= aksMaks; i++) {
    const dx = sx(i * t);
    s += `<path d="M${r1(midtV - dx)} ${topp}V${r1(topp + hoyde)}" stroke="${F.grid}" stroke-width="0.25"/>`;
    s += `<path d="M${r1(midtH + dx)} ${topp}V${r1(topp + hoyde)}" stroke="${F.grid}" stroke-width="0.25"/>`;
    const lab = tall(i * t);
    s += txt(midtV - dx, topp + hoyde + 4.2, lab, { size: 2.7, anchor: "middle", fill: F.ink2 });
    s += txt(midtH + dx, topp + hoyde + 4.2, lab, { size: 2.7, anchor: "middle", fill: F.ink2 });
  }

  for (let i = 0; i < n; i++) {
    const y = topp + hoyde - (i + 1) * rad + (rad - stolpe) / 2;
    const fra = i * steg;
    const navn = fra >= maksAlder ? `${maksAlder}+` : `${fra}–${fra + steg - 1}`;
    if (m[i]) s += `<rect x="${r1(midtV - sx(m[i]))}" y="${r1(y)}" width="${r1(sx(m[i]))}" height="${r1(stolpe)}" fill="${F.gronnFlate}"/>`;
    if (k[i]) s += `<rect x="${r1(midtH)}" y="${r1(y)}" width="${r1(sx(k[i]))}" height="${r1(stolpe)}" fill="${F.bla}"/>`;
    if (i % 2 === 0 || i === n - 1) {
      s += txt(midtV + navnBredde / 2 + gap / 2, y + stolpe * 0.82, navn,
        { size: 2.6, anchor: "middle", fill: F.ink2 });
    }
  }

  // Nullinjer og direkte merking i stedet for tegnforklaring
  s += `<path d="M${r1(midtV)} ${topp}V${r1(topp + hoyde)}" stroke="${F.zero}" stroke-width="0.4"/>`;
  s += `<path d="M${r1(midtH)} ${topp}V${r1(topp + hoyde)}" stroke="${F.zero}" stroke-width="0.4"/>`;
  s += txt(midtV - 1.2, 3.4, "Menn", { size: 3.3, weight: 700, anchor: "end", fill: F.gronn });
  s += txt(midtH + 1.2, 3.4, "Kvinner", { size: 3.3, weight: 700, fill: "#1d9de2" });
  s += txt(0, topp + hoyde + 8.4, "personer", { size: 2.7, fill: F.ink2 });
  return s;
}

/**
 * Folketall 1951–2026 som areal fra null. Serien er SSBs sammenslåtte
 * tidsserie for dagens kommuneinndeling, så sammenslåinger gir ikke brudd.
 */
export function folketall(d, b) {
  const { aar, verdier } = d.folketall;
  if (!verdier?.length) return "";
  const par = aar.map((a, i) => [a, verdier[i]]).filter(p => p[1] != null);
  if (par.length < 2) return "";
  const top = Math.max(...par.map(p => p[1]));
  const t = trinn(top, 3), aksMaks = Math.ceil(top / t) * t;
  const a0 = par[0][0], a1 = par[par.length - 1][0];

  const venstre = 18, hoyde = b.h - 12, bredde = b.w - venstre - 2;
  const px = a => venstre + ((a - a0) / (a1 - a0)) * bredde;
  const py = v => hoyde - (v / aksMaks) * hoyde;

  let s = hode(b, "Folketall", `Bosatte 1. januar, ${a0}–${a1}`);

  for (let i = 0; i * t <= aksMaks; i++) {
    const y = py(i * t);
    s += `<path d="M${r1(venstre)} ${r1(y)}H${r1(b.w)}" stroke="${i ? F.grid : F.zero}" stroke-width="${i ? 0.25 : 0.4}"/>`;
    s += txt(venstre - 1.6, y + 1, tall(i * t), { size: 2.7, anchor: "end", fill: F.ink2 });
  }

  const linje = par.map(([a, v]) => `${r1(px(a))} ${r1(py(v))}`).join("L");
  s += `<path d="M${linje}L${r1(px(a1))} ${r1(hoyde)}L${r1(px(a0))} ${r1(hoyde)}Z" fill="${F.gronn}" opacity="0.14"/>`;
  s += `<path d="M${linje}" fill="none" stroke="${F.gronn}" stroke-width="0.8" stroke-linejoin="round"/>`;

  for (const a of [a0, 1975, 2000, a1]) {
    if (a > a0 && a < a1 && (a - a0) / (a1 - a0) < 0.06) continue;
    s += txt(px(a), hoyde + 4.2, String(a),
      { size: 2.7, anchor: a === a0 ? "start" : a === a1 ? "end" : "middle", fill: F.ink2 });
  }

  // Siste verdi merkes direkte
  const siste = par[par.length - 1];
  s += `<circle cx="${r1(px(siste[0]))}" cy="${r1(py(siste[1]))}" r="0.9" fill="${F.gronn}"/>`;
  s += txt(b.w, py(siste[1]) - 2.6, tall(siste[1]), { size: 3.4, weight: 700, anchor: "end", fill: F.gronn });
  s += txt(venstre, hoyde + 8.4, "personer", { size: 2.7, fill: F.ink2 });
  return s;
}

/** Delområder etter folketall, sorterte liggende stolper. */
export function delomrader(d, b, maksRader = 12) {
  const liste = (d.delomrader || []).filter(x => x.bosatte > 0).slice(0, maksRader);
  if (liste.length < 3) return "";
  const top = Math.max(...liste.map(x => x.bosatte));
  const navnBredde = Math.min(34, b.w * 0.42);
  const tallBredde = 13;
  const hoyde = b.h - 10;
  const rad = hoyde / liste.length;
  const stolpe = Math.min(rad * 0.62, 4.2);
  const bredde = b.w - navnBredde - tallBredde;

  let s = hode(b, "Delområder", `Bosatte per 250-metersrute, summert, 2025`);
  liste.forEach((x, i) => {
    const y = i * rad + (rad - stolpe) / 2;
    const w = (x.bosatte / top) * bredde;
    s += `<rect x="${r1(navnBredde)}" y="${r1(y)}" width="${r1(Math.max(w, 0.3))}" height="${r1(stolpe)}" fill="${F.gronn}"/>`;
    s += txt(navnBredde - 1.6, y + stolpe * 0.82, x.navn, { size: 2.8, anchor: "end" });
    s += txt(navnBredde + w + 1.6, y + stolpe * 0.82, tall(x.bosatte), { size: 2.8, fill: F.ink2 });
  });
  s += `<path d="M${r1(navnBredde)} 0V${r1(liste.length * rad)}" stroke="${F.zero}" stroke-width="0.4"/>`;
  return s;
}

/** Tegnforklaring for tetthetsflaten: fem klasser med klassegrenser. */
export function tetthetsforklaring(terskler, b) {
  const ruteH = 3.4, gap = 1.3;
  let s = txt(0, -1.5, "Bosatte per kvadratkilometer", { size: 3.1, weight: 700 });
  const n = terskler.length;
  const bredde = Math.min(13, (b.w - (n - 1) * gap) / n);
  terskler.forEach((t, i) => {
    const x = i * (bredde + gap);
    s += `<rect x="${r1(x)}" y="2" width="${r1(bredde)}" height="${ruteH}" fill="${F.skala[i]}" stroke="${F.zero}" stroke-width="0.15"/>`;
    s += txt(x, 2 + ruteH + 3.4, tall(t), { size: 2.6, fill: F.ink2 });
  });
  s += txt(n * (bredde + gap), 2 + ruteH + 3.4, "og over", { size: 2.6, fill: F.ink2 });
  return s;
}
