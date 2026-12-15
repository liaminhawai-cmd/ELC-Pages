/* Match the model's consonants to the teacher's recordings: same spelling rules the teacher
   uses (voiceless stops clipped, voiced stops with a little schwa, continuants held), and the
   planner's rate searched so the model sounds as long as the recording. Prints a table and
   writes the chosen {ipa, rate} per consonant. */
const { call, Voice, wav } = require("./lab.js");
const { execFileSync } = require("child_process");
const fs = require("fs");
const teacher = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const OUT = process.argv[3];
const body = { female: 0, child: 0 }, F0 = 145, TMP = require("os").tmpdir() + "/elc-calib-tmp.wav";
const MAX_MS = 1100;       // hold a sound at most this long, however long the recording is
const TARGET_MS = { s: 540 };   // /s/: the hiss itself; the rest of that recording is breath after it

function spell(c) {
  if (["p", "t", "k", "tʃ", "h"].includes(c)) return c;          // voiceless: clipped, no vowel
  if (["b", "d", "g", "dʒ"].includes(c)) return c + "ə";          // voiced stops: a little schwa
  if (c === "w") return "w";
  return c + "ː";                                                 // fricatives, nasals, l, r: held
}
function render(ipa, rate) {
  const segs = call("tokenizeIpa", { text: ipa });
  const plan = call("planPhrases", { phrases: [{ segments: segs, intonation: "statement", pause: 0 }], options: { body, t0: 0, rate, f0: F0, englishSpeech: true } });
  const v = new Voice(48000, body); v.schedule(plan, 0.05, true);
  const a = v.render(Math.round((plan.end + 0.4) * 48000)); v.free();
  return { a, end: plan.end };
}
/* the same measures as analyse-recs.js: active length and the share of voiced slices */
function measure(a) {
  wav(a, 48000, TMP);
  const buf = execFileSync("ffmpeg", ["-v", "error", "-i", TMP, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"]);
  const x = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
  const fr = [];
  for (let s = 0; s + 400 <= x.length; s += 160) {
    const f = x.subarray(s, s + 400); let e = 0; for (const v of f) e += v * v;
    let best = 0; for (let L = 40; L <= 228; L++) { let p = 0, q = 0, r = 0; for (let i = 0; i + L < 400; i++) { p += f[i] * f[i + L]; q += f[i] * f[i]; r += f[i + L] * f[i + L]; } const c = p / Math.sqrt(q * r + 1e-12); if (c > best) best = c; }
    fr.push({ db: 10 * Math.log10(e / 400 + 1e-12), ac: best });
  }
  const top = Math.max(...fr.map((f) => f.db));
  const on = (f) => f.db > top - 35 && f.db > -58;
  const a0 = fr.findIndex(on), a1 = fr.length - 1 - [...fr].reverse().findIndex(on);
  const act = fr.slice(a0, a1 + 1);
  return { ms: act.length * 10, voiced: act.filter((f) => f.ac > 0.6 && f.db > top - 30).length / act.length };
}
function teacherVoiced(t) {   // from the run summary: share of V and M slices
  let v = 0, all = 0; for (const r of t.runs.split(" ")) { const ms = +r.slice(1); all += ms; if (r[0] === "V" || r[0] === "M") v += ms; } return all ? v / all : 0;
}

const chosen = {};
console.log("sound  model says   rate   model ms  teacher ms   voiced: model / teacher");
for (const [c, t] of Object.entries(teacher)) {
  const ipa = spell(c), target = TARGET_MS[c] || Math.min(MAX_MS, t.ms);
  let lo = 0.16, hi = 1.6, best = null;
  for (let i = 0; i < 9; i++) {             // slower rate = longer sound
    const rate = Math.sqrt(lo * hi), m = measure(render(ipa, rate).a);
    if (!best || Math.abs(m.ms - target) < Math.abs(best.m.ms - target)) best = { rate, m };
    if (m.ms > target) lo = rate; else hi = rate;
  }
  chosen[c] = { ipa, rate: Math.round(best.rate * 100) / 100 };
  console.log(`${("/" + c + "/").padEnd(6)} ${ipa.padEnd(11)} ${best.rate.toFixed(2)}   ${String(best.m.ms).padStart(5)}    ${String(t.ms).padStart(5)}${t.ms > MAX_MS ? "*" : " "}      ${best.m.voiced.toFixed(2)} / ${teacherVoiced(t).toFixed(2)}`);
}
console.log("* held to " + MAX_MS + " ms at most; pitch " + F0 + " Hz to match the recordings");
if (OUT) fs.writeFileSync(OUT, JSON.stringify(chosen));
