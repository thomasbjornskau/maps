import fs from "fs";
import { byggPlakat } from "../docs/js/poster.js";
const filer = fs.readdirSync("docs/data/kommune").filter(f => f.endsWith(".json")).sort();
let feil = 0, sum = 0, maksKB = 0, verst = "", tid = Date.now();
const mangler = { pyramide: [], folketall: [], delomr: 0, forklaring: [], naboerTomt: [] };
for (const f of filer) {
  const d = JSON.parse(fs.readFileSync(`docs/data/kommune/${f}`));
  try {
    const { svg, bokser, flate } = byggPlakat(d);
    const kb = svg.length / 1024; sum += kb;
    if (kb > maksKB) { maksKB = kb; verst = d.navn; }
    if (!bokser.pyramide) mangler.pyramide.push(d.navn);
    if (!bokser.folketall) mangler.folketall.push(d.navn);
    if (!bokser.forklaring) mangler.forklaring.push(d.navn);
    if (!flate.bånd.length) mangler.naboerTomt.push(d.navn);
    if (!/<\/svg>$/.test(svg)) throw new Error("ufullstendig svg");
  } catch (e) { feil++; console.log(`FEIL ${d.knr} ${d.navn}: ${e.message}`); }
}
console.log(`${filer.length} plakater, ${feil} feil, ${((Date.now()-tid)/1000).toFixed(0)} s`);
console.log(`snitt ${(sum/filer.length).toFixed(0)} KB, største ${maksKB.toFixed(0)} KB (${verst})`);
for (const [k, v] of Object.entries(mangler)) if (Array.isArray(v) && v.length) console.log(`  uten ${k}: ${v.length} ${v.slice(0,5).join(", ")}`);
