/* Rewrites the DATA block of ../voice.js from ../chimera.wasm: the engine's vowels, each fitted
   by CHIMERA's own calibration to measured formants, as mouth shapes (articulator values) at
   their places on the vowel chart. Run after replacing chimera.wasm with a new build:
     node pronunciation-mouth/build/make-voice.mjs
   The anchors: the English vowels the engine calibrates (Hillenbrand et al. 1995, men), plus
   /ɐ/ and /ɒ/, plus a close central rounded /ʉ/ made from /ɨ/'s tongue and /u/'s lips. /ɝ/ is
   kept apart: voice.js only uses it on the US chart. */
import { readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../", import.meta.url);
const x = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL("chimera.wasm", dir))), {}).exports;
const enc = new TextEncoder(), dec = new TextDecoder();
function call(fn, args = {}) {
  const bytes = enc.encode(JSON.stringify({ fn, ...args }));
  const p = x.chimera_alloc(bytes.length);
  new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
  const status = x.chimera_call(p, bytes.length);
  x.chimera_free(p, bytes.length);
  const v = JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, x.chimera_result_ptr(), x.chimera_result_len())));
  if (status !== 0) throw new Error(`engine ${fn}: ${v.error}`);
  return v;
}

const cat = call("catalog");
const REF = Object.fromEntries(cat.vowels.map((v) => [v.ipa, v]));
const T = cat.vowelTargets.male, keys = cat.articKeys, N = cat.neutral;
const vec = (a) => keys.map((k) => +((a[k] ?? N[k]).toFixed(4)));
const at = (k) => ({ k, b: REF[k].back, h: REF[k].height, v: vec(T[k].artic) });
const anchors = ["i", "ɪ", "e", "ɛ", "æ", "ə", "ɐ", "ʌ", "ɑ", "ɒ", "ɔ", "o", "ʊ", "u"].map(at);
const u = T["u"].artic;
anchors.push({ k: "ʉ", b: 0.5, h: 0, v: vec({ ...T["ɨ"].artic, lipAp: u.lipAp, lipProt: u.lipProt, lipWidth: u.lipWidth }) });
const DATA = { keys, anchors, rhotic: at("ɝ") };

const file = new URL("voice.js", dir);
const src = readFileSync(file, "utf8");
const line = /^  const DATA = .*;$/m;
if (!line.test(src)) throw new Error("voice.js has no DATA line");
writeFileSync(file, src.replace(line, `  const DATA = ${JSON.stringify(DATA)};`));
console.log(`voice.js: ${anchors.length} vowels + /ɝ/ written (engine ${call("version").crate})`);
