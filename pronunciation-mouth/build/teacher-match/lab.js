/* Lab harness: the CHIMERA engine in Node. Mirrors what the hub will do in the browser. */
const fs = require("fs");
const path = require("path");
const mod = new WebAssembly.Module(fs.readFileSync(path.join(__dirname, "..", "..", "chimera.wasm")));
const x = new WebAssembly.Instance(mod, {}).exports;
const enc = new TextEncoder(), dec = new TextDecoder();
function call(fn, args = {}) {
  const bytes = enc.encode(JSON.stringify({ fn, ...args }));
  const p = x.chimera_alloc(bytes.length);
  new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
  const status = x.chimera_call(p, bytes.length);
  x.chimera_free(p, bytes.length);
  const out = dec.decode(new Uint8Array(x.memory.buffer, x.chimera_result_ptr(), x.chimera_result_len()));
  const v = JSON.parse(out);
  if (status !== 0) throw new Error(`engine ${fn}: ${v.error}`);
  return v;
}
const CONTROL_KEYS = ["jaw","tbX","tbY","ttX","ttY","ttCurl","root","lipAp","lipProt","lipWidth","labiodental","velum","larynx","epilarynx","ventricular","lateral","dorsum","abduction","closure","breath","f0","vibrato"];
const KEY_INDEX = Object.fromEntries(CONTROL_KEYS.map((k, i) => [k, i]));
const GESTURE_RECORD = 272;
function writeGestures(buf, at, gestures, max) {
  const n = Math.min(gestures.length, max), dv = new DataView(buf, at, n * GESTURE_RECORD), bytes = new Uint8Array(buf, at, n * GESTURE_RECORD);
  for (let i = 0; i < n; i++) {
    const g = gestures[i], o = i * GESTURE_RECORD;
    const head = [g.t0, g.t1, g.rampIn, g.rampOut, g.strength, g.speed ?? NaN, g.releaseHold ?? NaN, g.tag ?? NaN];
    for (let j = 0; j < 8; j++) dv.setFloat64(o + j * 8, head[j], true);
    for (let k = 0; k < CONTROL_KEYS.length; k++) dv.setFloat64(o + 64 + k * 8, NaN, true);
    for (const [key, value] of Object.entries(g.targets)) { const k = KEY_INDEX[key]; if (k !== undefined && value !== undefined) dv.setFloat64(o + 64 + k * 8, value, true); }
    if (g.label === undefined) bytes[o + 240] = 255;
    else { let b = Array.from(enc.encode(g.label)); if (b.length > 24) { let n2 = 24; while (n2 > 0 && (b[n2] & 0xc0) === 0x80) n2--; b = b.slice(0, n2); } bytes[o + 240] = b.length; bytes.set(b, o + 241); }
  }
  return n;
}
const SOURCE_KEYS = ["f0","glide","pressure","breathiness","tension","fry","roughness","vibratoDepth","vibratoRate","drift","voiced","brightness"];
const ARTIC_KEYS = CONTROL_KEYS.slice(0, 17);
class Voice {
  constructor(sr = 48000, body = { female: 0, child: 0 }) {
    this.sr = sr; this.h = x.engine_new(sr);
    x.engine_set_body(this.h, body.female, body.child);
  }
  vals() { return new Float64Array(x.memory.buffer, x.engine_values(this.h), 32).fill(NaN); }
  artic(values, tipFree) { const v = this.vals(); for (const [k, val] of Object.entries(values)) { const i = ARTIC_KEYS.indexOf(k); if (i >= 0) v[i] = val; } x.engine_set_artic(this.h, tipFree === undefined ? 2 : tipFree ? 1 : 0); }
  source(values) { const v = this.vals(); for (const [k, val] of Object.entries(values)) { const i = SOURCE_KEYS.indexOf(k); if (i >= 0) v[i] = typeof val === "boolean" ? (val ? 1 : 0) : val; } x.engine_set_source(this.h); }
  gate(l) { x.engine_set_gate(this.h, l); }
  schedule(plan, lead = 0.03, replace = true) { const n = writeGestures(x.memory.buffer, x.engine_records(this.h), plan.gestures, 4000); return x.engine_schedule(this.h, n, lead, replace ? 1 : 0); }
  render(frames) { const out = new Float32Array(frames); let done = 0; while (done < frames) { const n = Math.min(4096, frames - done); const p = x.engine_render(this.h, n); out.set(new Float32Array(x.memory.buffer, p, n), done); done += n; } return out; }
  free() { x.engine_free(this.h); }
}
function wav(samples, sr, file) {
  const n = samples.length, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVE", 8); b.write("fmt ", 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, b);
}
module.exports = { x, call, Voice, wav, CONTROL_KEYS, ARTIC_KEYS, SOURCE_KEYS };
