// Gaussisk glatting, tilnærmet med tre bokspass (samme idé som d3.blur2).
// Tre bokspass ligger svært nær en gaussisk kurve. Kantene speiles, slik at
// summen av bosatte holdes og ingen forsvinner ut av rasteret.

// Radius som gir tre bokspass omtrent samme standardavvik som sigma.
function boksRadius(sigma) {
  return Math.max(1, Math.round(sigma * Math.sqrt(12 / 3 + 1) / 2));
}

// Ett bokspass langs en akse, med prefikssummer. Indeks utenfor kanten klemmes
// til nærmeste felt, som speiler kanten i stedet for å lekke masse ut.
function boks(felt, tmp, n, antall, steg0, steg1, r) {
  const bredde = 2 * r + 1;
  const pre = new Float64Array(n + 1);
  for (let k = 0; k < antall; k++) {
    const base = k * steg0;
    pre[0] = 0;
    for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + felt[base + i * steg1];
    const tot = pre[n];
    for (let i = 0; i < n; i++) {
      const a = i - r, b = i + r;
      // Klemte indekser: det som faller utenfor teller som randverdien.
      const lo = a < 0 ? 0 : a, hi = b > n - 1 ? n - 1 : b;
      let sum = pre[hi + 1] - pre[lo];
      if (a < 0) sum += (-a) * felt[base];
      if (b > n - 1) sum += (b - (n - 1)) * felt[base + (n - 1) * steg1];
      tmp[base + i * steg1] = sum / bredde;
      if (sum > tot * 1e9) break; // vern mot tallrot; skal aldri slå til
    }
  }
  felt.set(tmp);
}

export function blur2(felt, w, h, sigma) {
  if (!(sigma > 0)) return felt;
  const r = boksRadius(sigma);
  const tmp = new Float32Array(felt.length);
  for (let pass = 0; pass < 3; pass++) {
    boks(felt, tmp, w, h, w, 1, r);   // langs x, rad for rad
    boks(felt, tmp, h, w, 1, w, r);   // langs y, kolonne for kolonne
  }
  return felt;
}
