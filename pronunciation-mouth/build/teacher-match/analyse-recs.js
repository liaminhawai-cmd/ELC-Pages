/* Measure the teacher's consonant recordings (I can't listen; this is the next best thing).
   Usage: node analyse-recs.js <ids file> <recordings dir> [out.json]
   Per recording: trimmed length, a run-length summary of 10 ms slices labelled
     _ silence/closure, N hiss (noise), M voiced murmur (nasal/voiced consonant), V vowel-like
   and the voice's pitch (median f0 of voiced slices). */
const { execFileSync } = require("child_process");
const fs = require("fs");
const [idsFile, dir, outFile] = process.argv.slice(2);
const SR = 16000, WIN = 400, HOP = 160;

function decode(file) {
  const buf = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"], { maxBuffer: 64 << 20 });
  return new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
}
// radix-2 FFT magnitude of a 512-point frame (for the spectral centroid)
function centroid(x) {
  const N = 512, re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < Math.min(N, x.length); i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (x.length - 1)));
  for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= N; len <<= 1) {
    const a = -2 * Math.PI / len;
    for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k), xr = re[i + k + len / 2] * c - im[i + k + len / 2] * s, xi = re[i + k + len / 2] * s + im[i + k + len / 2] * c;
      re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi; re[i + k] += xr; im[i + k] += xi;
    }
  }
  let num = 0, den = 0;
  for (let k = 1; k < N / 2; k++) { const m = Math.hypot(re[k], im[k]); num += m * k * SR / N; den += m; }
  return den > 0 ? num / den : 0;
}
function analyse(x) {
  const frames = [];
  for (let s = 0; s + WIN <= x.length; s += HOP) {
    const f = x.subarray(s, s + WIN);
    let e = 0, z = 0; for (let i = 0; i < WIN; i++) { e += f[i] * f[i]; if (i && (f[i] >= 0) !== (f[i - 1] >= 0)) z++; }
    const rms = Math.sqrt(e / WIN), db = 20 * Math.log10(rms + 1e-9);
    // normalised autocorrelation, 70–400 Hz
    let best = 0, lag = 0;
    for (let L = 40; L <= 228; L++) {
      let a = 0, b = 0, c = 0; for (let i = 0; i + L < WIN; i++) { a += f[i] * f[i + L]; b += f[i] * f[i]; c += f[i + L] * f[i + L]; }
      const r = a / Math.sqrt(b * c + 1e-12); if (r > best) { best = r; lag = L; }
    }
    frames.push({ db, zcr: z / WIN, ac: best, f0: lag ? SR / lag : 0, cen: centroid(f) });
  }
  const top = Math.max(...frames.map((f) => f.db));
  const on = (f) => f.db > top - 35 && f.db > -58;
  let a = frames.findIndex(on), b = frames.length - 1 - [...frames].reverse().findIndex(on);
  const act = frames.slice(a, b + 1);
  const label = (f) => {
    if (f.db < top - 35) return "_";
    if (f.ac > 0.6 && f.zcr < 0.12) return f.cen > 600 && f.db > top - 14 ? "V" : "M";
    if (f.zcr > 0.15 || f.cen > 2200) return "N";
    return f.ac > 0.45 ? "M" : "N";
  };
  const labs = act.map(label);
  // run lengths, merging single-slice blips into neighbours
  for (let i = 1; i + 1 < labs.length; i++) if (labs[i - 1] === labs[i + 1] && labs[i] !== labs[i - 1]) labs[i] = labs[i - 1];
  const runs = [];
  for (const l of labs) { if (runs.length && runs[runs.length - 1][0] === l) runs[runs.length - 1][1] += 10; else runs.push([l, 10]); }
  const voiced = act.filter((f) => f.ac > 0.6 && f.db > top - 30).map((f) => f.f0).sort((p, q) => p - q);
  const f0 = voiced.length ? voiced[voiced.length >> 1] : 0;
  const tailV = runs.length && runs[runs.length - 1][0] === "V" ? runs[runs.length - 1][1] : 0;
  return { ms: act.length * 10, runs: runs.map(([l, ms]) => l + ms).join(" "), f0: Math.round(f0), tailVowelMs: tailV, startMs: a * 10 };
}

const out = {};
for (const line of fs.readFileSync(idsFile, "utf8").trim().split("\n")) {
  const [id, ipa, eg] = line.split(" ");
  const r = analyse(decode(`${dir}/${id}.mp3`));
  out[ipa] = Object.assign({ id, eg }, r);
  console.log(`${ipa.padEnd(3)} ${id.padEnd(3)} ${String(r.ms).padStart(4)} ms  f0 ${String(r.f0).padStart(3)}  tail vowel ${String(r.tailVowelMs).padStart(3)} ms   ${r.runs}`);
}
if (outFile) fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
const f0s = Object.values(out).map((r) => r.f0).filter(Boolean).sort((p, q) => p - q);
console.log("median voice pitch across recordings:", f0s[f0s.length >> 1], "Hz");
