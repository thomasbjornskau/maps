// Grensesnittet: velg kommune, se plakaten, last den ned.
import { byggPlakat } from "./poster.js";
import { tall, PALETTER, STANDARDPALETT } from "./charts.js";
import { lastNedPdf } from "./pdf.js";

const $ = s => document.querySelector(s);
let indeks = [], valgt = null, data = null, tegner = 0;
let palettNavn = localStorage.getItem("kp-palett") in PALETTER
  ? localStorage.getItem("kp-palett") : STANDARDPALETT;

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
    omrader: $("#swDel").checked,
    naboer: $("#swNab").checked,
    sjo: $("#swSjo").checked,
    sigma: +$("#sigma").value,
    palett: palettNavn,
  };
}

/** Fargevelgeren: skalaen vises som den er, ikke som et navn i en liste. */
function byggPaletter() {
  $("#paletter").innerHTML = Object.entries(PALETTER).map(([id, p]) => `
    <button class="palett${id === palettNavn ? " paa" : ""}" data-palett="${id}"
            role="radio" aria-checked="${id === palettNavn}" title="${p.kilde}">
      <span class="trinn">${p.skala.map(c => `<i style="background:${c}"></i>`).join("")}</span>
      <span class="palettnavn">${p.navn}</span>
    </button>`).join("");
  for (const b of document.querySelectorAll(".palett")) {
    b.addEventListener("click", () => {
      palettNavn = b.dataset.palett;
      localStorage.setItem("kp-palett", palettNavn);
      byggPaletter();
      tegn();
    });
  }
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
    $("#lastPdf").disabled = false;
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
      <div><dt>${data.inndeling === "bydel" ? "Bydeler" : "Delområder"}</dt><dd>${data.omrader.length || "–"}</dd></div>
    </dl>`;
}

async function velgKommune(knr) {
  if (!knr) return;
  valgt = knr;
  $("#plakat").innerHTML = `<p class="laster">Henter ${knr} …</p>`;
  $("#lastSvg").disabled = true;
  $("#lastPdf").disabled = true;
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

function filnavn(ext) {
  const navn = data.navn.replace(/[^\wÆØÅæøå -]/g, "").replace(/\s+/g, "-");
  return `kommuneplakat-${data.knr}-${navn}.${ext}`;
}

function lastNedSvg() {
  if (!data) return;
  const { svg } = byggPlakat(data, valg());
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filnavn("svg");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const PDF_TEKST = {
  laster: "Henter PDF-verktøy og skrifter …",
  tegner: "Tegner PDF-en …",
  lagrer: "Lagrer …",
  ferdig: "",
};

async function lastNedPdfKnapp() {
  if (!data) return;
  const knapp = $("#lastPdf"), status = $("#lastStatus");
  knapp.disabled = true;
  const { svg } = byggPlakat(data, valg());
  try {
    await lastNedPdf(svg, filnavn("pdf"), s => { status.textContent = PDF_TEKST[s] ?? ""; });
  } catch (e) {
    console.error(e);
    status.textContent = "Klarte ikke å lage PDF. Last ned SVG-en i stedet.";
  } finally {
    knapp.disabled = false;
  }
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
  byggPaletter();
  for (const id of ["#swDel", "#swNab", "#swSjo"]) $(id).addEventListener("change", tegn);
  $("#sigma").addEventListener("input", e => { $("#sigmaUt").textContent = `${e.target.value} m`; });
  $("#sigma").addEventListener("change", tegn);
  $("#lastSvg").addEventListener("click", lastNedSvg);
  $("#lastPdf").addEventListener("click", lastNedPdfKnapp);

  velgKommune(valgt);
})();
