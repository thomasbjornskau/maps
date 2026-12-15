// PDF-utgaven av plakaten: 500 × 700 mm, vektorgrafikk, innebygd skrift.
//
// Et trykkeri vil ha PDF. En SVG blir ofte avvist, og åpnes den i et program
// som mangler Open Sans, bytter programmet skrift og alle bredder forskyver
// seg. Her legges skriften inn i filen, så plakaten ser lik ut overalt.
//
// Både omformeren (rundt 500 KB) og skriftene (rundt 85 KB) hentes først når
// noen faktisk ber om en PDF. Den som bare ser på plakaten i nettleseren
// laster dem aldri.

let lastet = null;

async function last() {
  if (!lastet) {
    lastet = Promise.all([import("./vendor/pdf.mjs"), import("./font.js")])
      .then(([pdf, font]) => ({ ...pdf, FONTER: font.FONTER }));
  }
  return lastet;
}

/**
 * Lager PDF-en og laster den ned.
 *
 * svg2pdf måler tekstbredder gjennom DOM-en, så SVG-en må faktisk henge i
 * dokumentet mens den leses. Den legges derfor i en skjult boks utenfor
 * skjermen — ikke display:none, for da måler nettleseren ingenting.
 */
export async function lastNedPdf(svgTekst, filnavn, påStatus = () => {}) {
  påStatus("laster");
  const { jsPDF, svg2pdf, FONTER } = await last();

  påStatus("tegner");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: [500, 700], compress: true });

  // Skriftene må hete nøyaktig det SVG-en ber om, ellers faller jsPDF tilbake
  // til Helvetica uten å si fra. Både vekt og stilnavn registreres, fordi
  // omformeren spør om begge deler avhengig av hvordan teksten er merket.
  for (const f of FONTER) {
    doc.addFileToVFS(f.fil, f.data);
    doc.addFont(f.fil, "Open Sans", f.stil, f.vekt);
    if (f.vekt === 700) doc.addFont(f.fil, "Open Sans", "bold", "bold");
    if (f.vekt === 400) doc.addFont(f.fil, "Open Sans", "normal", "normal");
  }
  doc.setFont("Open Sans", "normal", 400);

  const boks = document.createElement("div");
  boks.setAttribute("aria-hidden", "true");
  boks.style.cssText = "position:absolute;left:-10000px;top:0;width:500mm;height:700mm;";
  boks.innerHTML = svgTekst;
  const el = boks.querySelector("svg");
  document.body.appendChild(boks);
  try {
    await svg2pdf(el, doc, { x: 0, y: 0, width: 500, height: 700 });
    påStatus("lagrer");
    doc.save(filnavn);
  } finally {
    boks.remove();
  }
  påStatus("ferdig");
}
