// Bygger alle 357 plakatene og teller det som kan gå galt uten å kaste feil:
// grafer som ikke fikk plass, navn som måtte droppes, filer som blir for store.
// Kjøres i alle tre palettene, fordi fargevalget endrer ingenting i oppsettet
// og det skal testen vise, ikke anta.
import fs from "fs";
import { byggPlakat } from "../docs/js/poster.js";
import { PALETTER } from "../docs/js/charts.js";

const filer = fs.readdirSync("docs/data/kommune").filter(f => f.endsWith(".json")).sort();
const pakker = filer.map(f => JSON.parse(fs.readFileSync(`docs/data/kommune/${f}`)));

function kjør(palett) {
  const r = {
    feil: 0, sumKB: 0, maksKB: 0, verst: "",
    utenPyramide: [], utenFolketall: [], utenForklaring: [], utenBånd: [],
    droppedeNaboer: 0, naboerTotalt: 0, verstNabo: ["", 0],
    droppedeDelomr: 0, innover: 0, avkortet: [],
  };
  for (const d of pakker) {
    try {
      const { svg, bokser, flate, droppet } = byggPlakat(d, { palett });
      const kb = svg.length / 1024; r.sumKB += kb;
      if (kb > r.maksKB) { r.maksKB = kb; r.verst = d.navn; }
      if (!bokser.pyramide) r.utenPyramide.push(d.navn);
      if (!bokser.folketall) r.utenFolketall.push(d.navn);
      if (!bokser.forklaring) r.utenForklaring.push(d.navn);
      if (!flate.bånd.length) r.utenBånd.push(d.navn);
      r.naboerTotalt += (d.naboer || []).length;
      r.droppedeNaboer += droppet.naboer;
      r.droppedeDelomr += droppet.delomrader;
      r.innover += droppet.innover;
      if (droppet.naboer > r.verstNabo[1]) r.verstNabo = [d.navn, droppet.naboer];
      const v = d.folketall.verdier, f = v.findIndex(x => x != null);
      if (f > 0) r.avkortet.push(`${d.navn} (fra ${d.folketall.aar[f]})`);
      if (!/<\/svg>$/.test(svg)) throw new Error("ufullstendig svg");
    } catch (e) {
      r.feil++;
      console.log(`FEIL ${d.knr} ${d.navn}: ${e.message}`);
    }
  }
  return r;
}

const t0 = Date.now();
let avvik = 0;
for (const p of Object.keys(PALETTER)) {
  const r = kjør(p);
  console.log(`\n=== palett ${p} ===`);
  console.log(`${pakker.length} plakater, ${r.feil} feil`);
  console.log(`snitt ${(r.sumKB / pakker.length).toFixed(0)} KB, største ${r.maksKB.toFixed(0)} KB (${r.verst})`);
  console.log(`nabonavn: ${r.naboerTotalt - r.droppedeNaboer} av ${r.naboerTotalt} plassert ` +
    `(${(100 * (1 - r.droppedeNaboer / r.naboerTotalt)).toFixed(1)} %), ` +
    `${r.innover} måtte innenfor grensa` +
    (r.droppedeNaboer ? `, verst: ${r.verstNabo[0]} mangler ${r.verstNabo[1]}` : ""));
  console.log(`delområdenavn droppet: ${r.droppedeDelomr}`);
  for (const k of ["utenPyramide", "utenFolketall", "utenForklaring", "utenBånd"]) {
    if (r[k].length) { console.log(`  ${k}: ${r[k].length} — ${r[k].slice(0, 6).join(", ")}`); avvik++; }
  }
  if (p === Object.keys(PALETTER)[0] && r.avkortet.length) {
    console.log(`  avkortet folketallsserie (SSB bakdaterer ikke delte kommuner): ` +
      `${r.avkortet.length} — ${r.avkortet.slice(0, 6).join(", ")}`);
  }
  avvik += r.feil;
}
console.log(`\n${((Date.now() - t0) / 1000).toFixed(0)} s. ${avvik ? "SE OVER AVVIKENE." : "Ingen avvik."}`);
process.exit(avvik ? 1 : 0);
