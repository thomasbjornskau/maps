// Regionvelger, forhåndsvisning og nedlasting.
import { byggPlakat } from "./poster.js";
import { lastNedPdf } from "./pdf.js";

const $ = s => document.querySelector(s);
let indeks = [], data = null, tegner = 0;

const nf = new Intl.NumberFormat("nb-NO");

async function last(senter) {
  $("#plakat").innerHTML = `<p class="laster">Henter …</p>`;
  $("#lastSvg").disabled = true;
  $("#lastPdf").disabled = true;
  const r = await fetch(`data/${senter}.json`);
  if (!r.ok) throw new Error(`Fant ikke data for ${senter}`);
  data = await r.json();
  tegn();
  fakta();
  history.replaceState(null, "", `?r=${senter}`);
}

function valg() {
  return {
    navn: $("#swNavn").checked,
    tall: $("#swTall").checked,
    merker: $("#swMerker").checked,
  };
}

function tegn() {
  if (!data) return;
  const nr = ++tegner;
  const t0 = performance.now();
  const { svg } = byggPlakat(data, valg());
  if (nr !== tegner) return;
  const boks = $("#plakat");
  boks.innerHTML = svg;
  boks.dataset.ms = Math.round(performance.now() - t0);
  $("#lastSvg").disabled = false;
  $("#lastPdf").disabled = false;
}

function fakta() {
  const soner = Object.entries(data.folketallPerSone)
    .map(([s, v]) => `<div><dt>${s === "0" ? "Senteret" : "Sone " + s}</dt><dd>${nf.format(v)}</dd></div>`)
    .join("");
  $("#fakta").innerHTML = `
    <h2>${data.tittel}</h2>
    <dl>
      <div><dt>Kommuner</dt><dd>${data.kommuner.length}</dd></div>
      <div><dt>Folketall</dt><dd>${nf.format(data.folketall)}</dd></div>
      <div><dt>Andel av Norge</dt><dd>${data.andelAvNorge.toLocaleString("nb-NO")} %</dd></div>
      ${soner}
    </dl>
    <p class="note">Sonene er andelen sysselsatte som arbeider i
    ${data.senternavn}: over ${data.soner[0]} %, ${data.soner[1]} %, ${data.soner[2]} %,
    og under. Senteret er sin egen sone.</p>`;
}

function filnavn(ext) {
  const n = data.tittel.replace(/[^\wÆØÅæøå -]/g, "").replace(/\s+/g, "-").toLowerCase();
  return `${n}.${ext}`;
}

function lastNedSvg() {
  if (!data) return;
  const { svg } = byggPlakat(data, valg());
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  a.download = filnavn("svg");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const PDF_TEKST = { laster: "Henter PDF-verktøy og skrifter …", tegner: "Tegner PDF-en …", lagrer: "Lagrer …", ferdig: "" };

async function lastNedPdfKnapp() {
  if (!data) return;
  const knapp = $("#lastPdf"), status = $("#lastStatus");
  knapp.disabled = true;
  try {
    const { svg } = byggPlakat(data, valg());
    await lastNedPdf(svg, filnavn("pdf"), s => { status.textContent = PDF_TEKST[s] ?? ""; });
  } catch (e) {
    console.error(e);
    status.textContent = "Klarte ikke å lage PDF. Last ned SVG-en i stedet.";
  } finally {
    knapp.disabled = false;
  }
}

async function start() {
  indeks = (await (await fetch("data/regioner.json")).json()).regioner;
  const vel = $("#region");
  vel.innerHTML = indeks.map(r =>
    `<option value="${r.senter}">${r.tittel} — ${nf.format(r.folketall)} innbyggere</option>`).join("");
  for (const id of ["#swNavn", "#swTall", "#swMerker"]) $(id).addEventListener("change", tegn);
  vel.addEventListener("change", () => last(vel.value));
  $("#lastSvg").addEventListener("click", lastNedSvg);
  $("#lastPdf").addEventListener("click", lastNedPdfKnapp);
  const fra = new URLSearchParams(location.search).get("r");
  const valgt = indeks.some(r => r.senter === fra) ? fra : indeks[0].senter;
  vel.value = valgt;
  await last(valgt);
}

start().catch(e => { $("#plakat").innerHTML = `<p class="laster">Noe gikk galt: ${e.message}</p>`; });
