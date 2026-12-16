// Bygger alle åtte plakatene og teller det som kan gå galt uten å kaste feil.
import fs from "fs";
import { byggPlakat } from "../docs/js/poster.js";

const idx = JSON.parse(fs.readFileSync("docs/data/regioner.json", "utf8")).regioner;
let avvik = 0;
console.log(`${"region".padEnd(24)} ${"komm".padStart(5)} ${"navn".padStart(5)} ${"KB".padStart(5)}  merknad`);
for (const r of idx) {
  const d = JSON.parse(fs.readFileSync(`docs/data/${r.senter}.json`, "utf8"));
  try {
    const { svg } = byggPlakat(d);
    const navn = (svg.match(/<text /g) || []).length;
    const merk = [];
    if (!/<\/svg>$/.test(svg)) { merk.push("ufullstendig svg"); avvik++; }
    if (!d.kommuner.some(k => k.sone === 0)) { merk.push("mangler senter"); avvik++; }
    if (!d.sjo?.length && ["4601","5501","1508","1804","1103"].includes(d.senter)) {
      merk.push("kystregion uten sjø"); avvik++;
    }
    const sum = Object.values(d.folketallPerSone).reduce((a, b) => a + b, 0);
    if (sum !== d.folketall) { merk.push(`soner summerer til ${sum}, ikke ${d.folketall}`); avvik++; }
    if (!d.tidsmerker?.length) merk.push("ingen reisetidsmerker");
    console.log(`${d.tittel.padEnd(24)} ${String(d.kommuner.length).padStart(5)} ` +
      `${String(navn).padStart(5)} ${(svg.length/1024).toFixed(0).padStart(5)}  ${merk.join(", ")}`);
  } catch (e) {
    avvik++;
    console.log(`${d.tittel.padEnd(24)} FEIL: ${e.message}`);
  }
}
console.log(avvik ? `\n${avvik} avvik.` : "\nIngen avvik.");
process.exit(avvik ? 1 : 0);
