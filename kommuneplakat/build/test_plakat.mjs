import fs from "fs";
import { byggPlakat } from "../docs/js/poster.js";
const ut = "build/svg"; fs.mkdirSync(ut, { recursive: true });
for (const knr of process.argv.slice(2)) {
  const d = JSON.parse(fs.readFileSync(`docs/data/kommune/${knr}.json`));
  const t0 = Date.now();
  const { svg, flate, bokser } = byggPlakat(d);
  fs.writeFileSync(`${ut}/${knr}.svg`, svg);
  console.log(`${knr} ${d.navn.padEnd(20)} ${(svg.length/1024).toFixed(0).padStart(4)} KB ${String(Date.now()-t0).padStart(4)}ms ` +
    `bånd=${flate.bånd.length} bokser=${Object.entries(bokser).map(([k,b])=>`${k}@${Math.round(b.x)},${Math.round(b.y)}`).join(" ")}`);
}
