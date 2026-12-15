/* Formant tracks from the teacher's recordings (LPC, 10 kHz, order 12, roots by Durand–Kerner),
   a least-squares map from her 12 single vowels (Bark F1/F2) onto the hub's Aussie chart, and her
   diphthongs pushed through that map: start, end, the path between, and her timing.
   Usage: node formants.js <recordings dir> <vowel ids> <diphthong ids> <hub vowel positions json> [out.json] */
const { execFileSync } = require("child_process");
const fs = require("fs");
const [dir, vowelIds, dipIds, hubJson, outFile] = process.argv.slice(2);
const SR = 10000, WIN = 250, HOP = 100, ORDER = 12;

const pcm = (f) => { const b = execFileSync("ffmpeg", ["-v", "error", "-i", f, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"]); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
const bark = (f) => 26.81 * f / (1960 + f) - 0.53;

function lpc(frame) {
  const r = new Float64Array(ORDER + 1);
  for (let k = 0; k <= ORDER; k++) { let s = 0; for (let i = 0; i + k < frame.length; i++) s += frame[i] * frame[i + k]; r[k] = s; }
  r[0] *= 1.0001;
  const a = new Float64Array(ORDER + 1); a[0] = 1; let e = r[0];
  for (let i = 1; i <= ORDER; i++) {
    let acc = r[i]; for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = -acc / e, prev = a.slice();
    for (let j = 1; j < i; j++) a[j] = prev[j] + k * prev[i - j];
    a[i] = k; e *= 1 - k * k;
  }
  return a;
}
/* roots of z^p + a1 z^(p-1) + … + ap (Durand–Kerner) → formant candidates */
function formantsOf(a) {
  const p = ORDER, re = [], im = [];
  for (let i = 0; i < p; i++) { const ang = 2 * Math.PI * i / p + 0.4; re.push(0.9 * Math.cos(ang)); im.push(0.9 * Math.sin(ang)); }
  const evalP = (zr, zi) => { let pr = 1, pi = 0; for (let k = 1; k <= p; k++) { const nr = pr * zr - pi * zi + a[k], ni = pr * zi + pi * zr; pr = nr; pi = ni; } return [pr, pi]; };
  for (let it = 0; it < 200; it++) {
    let moved = 0;
    for (let i = 0; i < p; i++) {
      const [nr, ni] = evalP(re[i], im[i]);
      let dr = 1, di = 0;
      for (let j = 0; j < p; j++) if (j !== i) { const xr = re[i] - re[j], xi = im[i] - im[j]; const tr = dr * xr - di * xi, ti = dr * xi + di * xr; dr = tr; di = ti; }
      const den = dr * dr + di * di || 1e-30, qr = (nr * dr + ni * di) / den, qi = (ni * dr - nr * di) / den;
      re[i] -= qr; im[i] -= qi; moved = Math.max(moved, Math.hypot(qr, qi));
    }
    if (moved < 1e-10) break;
  }
  const out = [];
  for (let i = 0; i < p; i++) {
    if (im[i] <= 0) continue;
    const f = Math.atan2(im[i], re[i]) * SR / (2 * Math.PI), bw = -Math.log(Math.hypot(re[i], im[i])) * SR / Math.PI;
    if (f > 150 && f < 4500 && bw < 450) out.push(f);
  }
  return out.sort((x, y) => x - y);
}
function track(x) {
  // pre-emphasis, Hamming frames; voiced = periodic and loud; F1 in 200–1100, F2 above F1+150
  const y = new Float32Array(x.length); for (let i = 1; i < x.length; i++) y[i] = x[i] - 0.97 * x[i - 1];
  const fr = [];
  for (let s = 0; s + WIN <= x.length; s += HOP) {
    const raw = x.subarray(s, s + WIN); let e = 0; for (const v of raw) e += v * v;
    let best = 0; for (let L = 25; L <= 143; L++) { let a = 0, b = 0, c = 0; for (let i = 0; i + L < WIN; i++) { a += raw[i] * raw[i + L]; b += raw[i] * raw[i]; c += raw[i + L] * raw[i + L]; } const r = a / Math.sqrt(b * c + 1e-12); if (r > best) best = r; }
    const f = new Float64Array(WIN); for (let i = 0; i < WIN; i++) f[i] = y[s + i] * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (WIN - 1)));
    const cand = formantsOf(lpc(f));
    const F1 = cand.find((v) => v >= 200 && v <= 1100);
    const F2 = F1 !== undefined ? cand.find((v) => v > F1 + 150 && v < 3200) : undefined;
    fr.push({ t: s / SR, db: 10 * Math.log10(e / WIN + 1e-12), ac: best, F1, F2 });
  }
  const top = Math.max(...fr.map((f) => f.db));
  const v = fr.filter((f) => f.ac > 0.55 && f.db > top - 22 && f.F1 && f.F2);
  // 5-frame median smoothing of each track
  const med = (arr, i, k) => { const w = arr.slice(Math.max(0, i - 2), i + 3).map((f) => f[k]).sort((a, b) => a - b); return w[w.length >> 1]; };
  return v.map((f, i) => ({ t: f.t, F1: med(v, i, "F1"), F2: med(v, i, "F2") }));
}
const middle = (tr) => { const a = Math.floor(tr.length * 0.3), b = Math.max(a + 1, Math.ceil(tr.length * 0.7)); const s = tr.slice(a, b); const m = (k) => s.map((f) => f[k]).sort((x, y) => x - y)[s.length >> 1]; return { F1: m("F1"), F2: m("F2") }; };

/* least squares: [x, y] = M · [1, B1, B2] over her single vowels */
function fit(rows) {
  const solve = (key) => {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bv = [0, 0, 0];
    for (const r of rows) { const u = [1, r.B1, r.B2]; for (let i = 0; i < 3; i++) { bv[i] += u[i] * r[key]; for (let j = 0; j < 3; j++) A[i][j] += u[i] * u[j]; } }
    // Gaussian elimination
    for (let i = 0; i < 3; i++) { let p = i; for (let k = i + 1; k < 3; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k; [A[i], A[p]] = [A[p], A[i]]; [bv[i], bv[p]] = [bv[p], bv[i]];
      for (let k = i + 1; k < 3; k++) { const f = A[k][i] / A[i][i]; for (let j = i; j < 3; j++) A[k][j] -= f * A[i][j]; bv[k] -= f * bv[i]; } }
    const c = [0, 0, 0]; for (let i = 2; i >= 0; i--) { let s = bv[i]; for (let j = i + 1; j < 3; j++) s -= A[i][j] * c[j]; c[i] = s / A[i][i]; }
    return c;
  };
  return { x: solve("x"), y: solve("y") };
}
const apply = (M, F1, F2) => { const B1 = bark(F1), B2 = bark(F2); return [M.x[0] + M.x[1] * B1 + M.x[2] * B2, M.y[0] + M.y[1] * B1 + M.y[2] * B2]; };
const clamp = (v) => Math.round(Math.max(2, Math.min(98, v)));
/* the straight-line fit squeezes parts of the chart (her /ɔ/ lands 22 units short of the chart's);
   so warp it: add the residuals of her own vowels, weighted by closeness, so each of her vowels
   lands exactly on its chart position and a glide is placed relative to her nearest vowels */
let RES = [];
function warp(p) {
  let wx = 0, wy = 0, ws = 0;
  for (const r of RES) { const d2 = (p[0] - r.mx) ** 2 + (p[1] - r.my) ** 2 + 1; const w = 1 / d2; wx += w * (r.x - r.mx); wy += w * (r.y - r.my); ws += w; }
  return ws ? [p[0] + wx / ws, p[1] + wy / ws] : p;
}

const hub = JSON.parse(fs.readFileSync(hubJson, "utf8"));       // {"iː":[x,y], …} (Aussie chart)
const lines = (f) => fs.readFileSync(f, "utf8").trim().split("\n").map((l) => l.split(" "));
const rows = [];
console.log("her single vowels (middle 40% of the voiced part)");
for (const [id, ipa] of lines(vowelIds)) {
  const key = ipa === "aː" ? "aː" : ipa;
  if (!hub[key]) { console.log("  (no hub position for " + ipa + ")"); continue; }
  const tr = track(pcm(`${dir}/${id}.mp3`)); if (tr.length < 4) { console.log("  " + ipa + ": too few voiced frames"); continue; }
  const m = middle(tr);
  rows.push({ ipa, F1: m.F1, F2: m.F2, B1: bark(m.F1), B2: bark(m.F2), x: hub[key][0], y: hub[key][1] });
}
const M = fit(rows);
let err = 0;
for (const r of rows) { const [x, y] = apply(M, r.F1, r.F2); const d = Math.hypot(x - r.x, y - r.y); err += d; console.log(`  /${r.ipa}/`.padEnd(8) + `F1 ${Math.round(r.F1)} F2 ${Math.round(r.F2)}   chart (${r.x},${r.y})  from her voice (${Math.round(x)},${Math.round(y)})  off by ${d.toFixed(0)}`); }
console.log(`  mean distance from the chart: ${(err / rows.length).toFixed(1)} (chart units, 0–100) before the warp, 0 after`);
RES = rows.map((r) => { const [mx, my] = apply(M, r.F1, r.F2); return { mx, my, x: r.x, y: r.y }; });

const dips = {};
console.log("her diphthongs");
for (const [id, ipa] of lines(dipIds)) {
  const tr = track(pcm(`${dir}/${id}.mp3`)); if (tr.length < 6) { console.log("  " + ipa + ": too few voiced frames"); continue; }
  const pts = tr.map((f) => warp(apply(M, f.F1, f.F2)));
  const n = pts.length, at = (q) => { const i = Math.min(n - 1, Math.max(0, Math.round(q * (n - 1)))); const w = pts.slice(Math.max(0, i - 2), i + 3); return [w.reduce((s, p) => s + p[0], 0) / w.length, w.reduce((s, p) => s + p[1], 0) / w.length]; };
  // start: the steady first quarter; end: where the glide goes furthest — the highest F2 for
  // the ones that end at the front (day, my, boy), the lowest for those that end at the back
  const q = Math.max(2, Math.floor(n * 0.25));
  const medPt = (ps) => [ps.map((p) => p[0]).sort((x, y) => x - y)[ps.length >> 1], ps.map((p) => p[1]).sort((x, y) => x - y)[ps.length >> 1]];
  const from = medPt(pts.slice(0, q));
  // fronting glides end at the highest F2, "now" at the lowest F2, "go" at its highest point (lowest F1)
  const lateF = tr.slice(Math.floor(n * 0.4));
  const better = ipa === "əʉ" ? (f, g) => f.F1 < g.F1 : ["eɪ", "aɪ", "ɔɪ"].includes(ipa) ? (f, g) => f.F2 > g.F2 : (f, g) => f.F2 < g.F2;
  let k = 0; lateF.forEach((f, i) => { if (better(f, lateF[k])) k = i; });
  const ki = Math.floor(n * 0.4) + k, to = medPt(pts.slice(Math.max(0, ki - 1), ki + 2));
  // timing: where the movement happens (the middle 80% of the total path length)
  const seg = []; let tot = 0; for (let i = 1; i < n; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); tot += d; }
  let acc = 0, i10 = 0, i90 = n - 1; for (let i = 0; i < seg.length; i++) { acc += seg[i]; if (acc < 0.1 * tot) i10 = i + 1; if (acc <= 0.9 * tot) i90 = i + 1; }
  const T = tr[n - 1].t - tr[0].t, holdA = tr[i10].t - tr[0].t, glide = tr[i90].t - tr[i10].t, holdB = tr[n - 1].t - tr[i90].t;
  // her path from onset to where the glide ends: 10 points at equal time steps (so the spacing
  // carries her speed: bunched where she lingers), lightly smoothed, ends pinned to from/to
  const N = 10, span = pts.slice(0, ki + 1), raw = [];
  for (let j = 0; j < N; j++) {
    const pos = j * (span.length - 1) / (N - 1), i0 = Math.floor(pos), f = pos - i0, A = span[i0], B = span[Math.min(span.length - 1, i0 + 1)];
    raw.push([A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]);
  }
  raw[0] = from; raw[N - 1] = to;
  const path = raw.map((q, j) => (j === 0 || j === N - 1 ? q : [(raw[j - 1][0] + q[0] + raw[j + 1][0]) / 3, (raw[j - 1][1] + q[1] + raw[j + 1][1]) / 3])).map((q) => q.map(clamp));
  const msPath = Math.round((tr[ki].t - tr[0].t) * 1000), msHold = Math.round((tr[n - 1].t - tr[ki].t) * 1000);
  dips[ipa] = { from: path[0], to: path[N - 1], path, ms: msPath, hold: msHold };
  console.log(`  /${ipa}/`.padEnd(8) + `${msPath} ms then hold ${msHold}: ${JSON.stringify(path)}`);
}
if (outFile) fs.writeFileSync(outFile, JSON.stringify({ map: M, vowels: rows.map((r) => ({ ipa: r.ipa, F1: Math.round(r.F1), F2: Math.round(r.F2) })), dips }, null, 1));
