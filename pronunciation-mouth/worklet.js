/* Pronunciation Hub — the mouth-model voice on the audio thread.
   The engine is CHIMERA (github.com/jamesondh/chimera-vocal-synth, MIT licence:
   see LICENSE-CHIMERA.txt), compiled to chimera.wasm. This file only passes the
   hub's messages to it and copies its sound out; see README.md for how it was built.

   Messages from the page, applied between render blocks in the order they arrive:
     { artic: {jaw, tbX, …} }   where the tongue, jaw and lips are (missing keys stay put)
     { source: {f0, glide, voiced, …} }   the voice: pitch and how it moves
     { gate: 0 | 1 }   breathe out and voice (1) or stop (0)
   Messages to the page: { type: "load", load } about four times a second while it
   sounds (share of the real-time budget the engine used), { type: "error", message }. */
const ARTIC_KEYS = ["jaw", "tbX", "tbY", "ttX", "ttY", "ttCurl", "root", "lipAp", "lipProt", "lipWidth", "labiodental", "velum", "larynx", "epilarynx", "ventricular", "lateral", "dorsum"];
const SOURCE_KEYS = ["f0", "glide", "pressure", "breathiness", "tension", "fry", "roughness", "vibratoDepth", "vibratoRate", "drift", "voiced", "brightness"];

class MouthProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options.processorOptions;
    this.failed = false;
    this.asleep = true;          // nothing to render until the page says something
    this.gate = 0;
    this.silent = 0;
    this.spent = 0;              // ms spent in the engine since the last load report
    this.blocks = 0;
    try {
      this.x = new WebAssembly.Instance(o.module, {}).exports;
      this.h = this.x.engine_new(sampleRate);
      this.x.engine_set_body(this.h, o.body.female, o.body.child);
    } catch (err) { this.fail(err); }
    this.port.onmessage = (e) => { if (!this.failed) { try { this.handle(e.data); } catch (err) { this.fail(err); } } };
  }

  fail(err) {
    if (this.failed) return;
    this.failed = true;
    this.port.postMessage({ type: "error", message: String(err && err.message || err) });
  }

  values() {
    return new Float64Array(this.x.memory.buffer, this.x.engine_values(this.h), 32).fill(NaN);
  }

  handle(m) {
    const x = this.x, h = this.h;
    this.asleep = false; this.silent = 0;
    if (m.artic) {
      const v = this.values();
      ARTIC_KEYS.forEach((k, i) => { if (typeof m.artic[k] === "number") v[i] = m.artic[k]; });
      x.engine_set_artic(h, 2);
    }
    if (m.source) {
      const v = this.values();
      SOURCE_KEYS.forEach((k, i) => { const s = m.source[k]; if (typeof s === "number") v[i] = s; else if (typeof s === "boolean") v[i] = s ? 1 : 0; });
      x.engine_set_source(h);
    }
    if (typeof m.gate === "number") { this.gate = m.gate; x.engine_set_gate(h, m.gate); }
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || !out.length) return true;
    const ch = out[0];
    if (this.failed || this.asleep) { for (const c of out) c.fill(0); return true; }
    const t0 = Date.now();
    let peak = 0;
    try {
      const p = this.x.engine_render(this.h, ch.length);
      ch.set(new Float32Array(this.x.memory.buffer, p, ch.length));
      for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (!(a <= 1e3)) throw new Error("the airway went unstable"); if (a > peak) peak = a; }
    } catch (err) { ch.fill(0); this.fail(err); return true; }
    for (let c = 1; c < out.length; c++) out[c].set(ch);
    this.spent += Date.now() - t0;
    // after the voice stops and the sound has died away, stop simulating (saves the battery)
    if (this.gate === 0 && peak < 1e-5) { this.silent += ch.length; if (this.silent > sampleRate * 0.6) this.asleep = true; }
    else this.silent = 0;
    if (++this.blocks >= 96) {
      this.port.postMessage({ type: "load", load: this.spent / (this.blocks * ch.length / sampleRate * 1000) });
      this.spent = 0; this.blocks = 0;
    }
    return true;
  }
}

registerProcessor("elc-mouth", MouthProcessor);
