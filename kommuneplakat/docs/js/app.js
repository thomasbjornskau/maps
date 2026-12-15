// Grensesnittet: velg kommune, se plakaten, last den ned.
import { byggPlakat } from "./poster.js";
import { tall } from "./charts.js";

const $ = s => document.querySelector(s);
let indeks = [], valgt = null, data = null, tegner = 0;

async function hent(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

function fyllListe(filter = "") {
  const f = filter.trim().toLowerCase();
  const treff = f ? indeks.filter(k => k.navn.toLowerCase().includes(f) || k.fylke.toLowerCase().includes(f) || k.knr.startsWith(f)) : indeks;
  const sel = $("#kommune");
  const fylker = [...new Set(treff.map(k => k.fylke))];
  sel.innerHTML = fylker.map(fy =>
    `<optgroup label="${fy}">` +
    treff.filter(k => k.fylke === fy).map(k =>
      `<option value="${k.knr}"${k.knr === valgt ? " selected" : ""}>${k.navn}</option>`).join("") +
    `</optgroup>`).join("");
  sel.size = 1;
  if (treff.length && !treff.some(k => k.knr === valgt)) sel.value = treff[0].knr;
  return treff;
}

function valg() {
  return {
    delomrader: $("#swDel").checked,
    naboer: $("#swNab").checked,
    sigma: +$("#sigma").value,
  };
}

function tegn() {
  if (!data) return;
  const n = ++tegner;
  const boks = $("#plakat");
  boks.setAttribute("aria-busy", "true");
  // Lar nettleseren male «tegner …» før den tunge jobben starter
  requestAnimationFrame(() => {
    if (n !== tegner) return;
    const t0 = performance.now();
    const { svg } = byggPlakat(data, valg());
    boks.innerHTML = svg;
    const el = boks.querySelector("svg");
    el.removeAttribute("width"); el.removeAttribute("height");
    el.setAttribute("preserveAspectRatio", "xMidYMid meet");
    boks.removeAttribute("aria-busy");
    boks.dataset.ms = Math.round(performance.now() - t0);
    $("#lastSvg").disabled = false;
  });
}

function fakta() {
  const el = $("#fakta");
  if (!data) { el.hidden = true; return; }
  const v = data.folketall.verdier, a = data.folketall.aar;
  const første = v.findIndex(x => x != null);
  const endring = v.at(-1) - v[første];
  const topp = Math.max(...v.filter(x => x != null));
  const toppÅr = a[v.indexOf(topp)];
  el.hidden = false;
  el.innerHTML = `<h2>${data.navn}</h2>
    <p class="meta">${data.fylke !== data.navn ? data.fylke + " · " : ""}${data.knr} · ${data.senter.tekst}</p>
    <dl>
      <div><dt>Bosatte ${a.at(-1)}</dt><dd>${tall(v.at(-1))}</dd></div>
      <div><dt>Endring siden ${a[første]}</dt><dd class="${endring < 0 ? "ned" : "opp"}">${endring > 0 ? "+" : "−"}${tall(Math.abs(endring))}</dd></div>
      <div><dt>Høyest</dt><dd>${tall(topp)} <span class="sv">i ${toppÅr}</span></dd></div>
      <div><dt>Areal</dt><dd>${tall(data.areal)} km²</dd></div>
      <div><dt>Bebodde ruter</dt><dd>${tall(data.rutenett.filter(r => r[2] > 0).length)}</dd></div>
      <div><dt>Delområder</dt><dd>${data.delomrader.length || "–"}</dd></div>
    </dl>`;
}

async function velgKommune(knr) {
  if (!knr) return;
  valgt = knr;
  $("#plakat").innerHTML = `<p class="laster">Henter ${knr} …</p>`;
  $("#lastSvg").disabled = true;
  try {
    data = await hent(`data/kommune/${knr}.json`);
  } catch (e) {
    $("#plakat").innerHTML = `<p class="laster">Fant ikke data for ${knr}.</p>`;
    console.error(e); return;
  }
  history.replaceState(null, "", `?k=${knr}`);
  fakta();
  tegn();
}

function lastNed() {
  if (!data) return;
  const { svg } = byggPlakat(data, valg());
  const navn = data.navn.replace(/[^\wÆØÅæøå -]/g, "").replace(/\s+/g, "-");
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `kommuneplakat-${data.knr}-${navn}.svg`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

(async function start() {
  try {
    const d = await hent("data/kommuner.json");
    indeks = d.kommuner;
  } catch (e) {
    $("#plakat").innerHTML = `<p class="laster">Klarte ikke å laste kommunelista.</p>`;
    console.error(e); return;
  }
  const fraUrl = new URLSearchParams(location.search).get("k");
  valgt = indeks.some(k => k.knr === fraUrl) ? fraUrl : "0301";
  fyllListe();
  $("#kommune").value = valgt;

  $("#sok").addEventListener("input", e => {
    const treff = fyllListe(e.target.value);
    if (treff.length === 1) velgKommune(treff[0].knr);
  });
  $("#sok").addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); velgKommune($("#kommune").value); }
  });
  $("#kommune").addEventListener("change", e => velgKommune(e.target.value));
  for (const id of ["#swDel", "#swNab"]) $(id).addEventListener("change", tegn);
  $("#sigma").addEventListener("input", e => { $("#sigmaUt").textContent = `${e.target.value} m`; });
  $("#sigma").addEventListener("change", tegn);
  $("#lastSvg").addEventListener("click", lastNed);

  velgKommune(valgt);
})();
