import fs from "fs";
import { byggPlakat } from "../docs/js/poster.js";
fs.mkdirSync("build/svg", { recursive: true });
const koder = process.argv.slice(2);
for (const k of koder) {
  const d = JSON.parse(fs.readFileSync(`docs/data/${k}.json`, "utf8"));
  const { svg } = byggPlakat(d);
  fs.writeFileSync(`build/svg/${k}.svg`, svg);
  console.log(`${d.tittel.padEnd(24)} ${(svg.length/1024).toFixed(0)} KB`);
}
