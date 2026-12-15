/* Pronunciation Hub — the mouth-model voice on the audio thread.
   The engine is CHIMERA (github.com/jamesondh/chimera-vocal-synth, MIT licence:
   see LICENSE-CHIMERA.txt), compiled to chimera.wasm. This file only passes the
   hub's messages to it and copies its sound out; see README.md for how it was built.

   Messages from the page, applied between render blocks in the order they arrive:
     { artic: {jaw, tbX, …} }   where the tongue, jaw and lips are (missing keys stay put)
     { source: {f0, glide, voiced, …} }   the voice: pitch and how it moves
     { gate: 0 | 1 }   breathe out and voice (1) or stop (0)
     { telemetry: true | false }   post what the airway is doing, for the mouth view
     { plan: ArrayBuffer, n, lead, mute }   speak n planned gestures (CHIMERA's speech planner,
         run on the page; the buffer holds the engine's 272-byte gesture records), muted or not
     { stopPlan: true }   stop planned speech
   A chart voice (source or gate messages) always takes over from planned speech, unmuted.
   Messages to the page: { type: "load", load } about four times a second while it
   sounds (share of the real-time budget the engine used), { type: "error", message },
   and with telemetry on, { type: "tele", t, nPh, nOr, sr } every 6 blocks (~60 Hz) while it
   sounds: CHIMERA's VoiceTelemetry (articulation, areas, pressure, flow, noise), decoded as
   CHIMERA's own src/worklet/telemetry.ts does. */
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
    this.tele = false;           // post telemetry for the mouth view?
    this.mute = false;           // planned speech shown in the mouth view without sound
    this.speaking = false;       // planned speech scheduled
    this.teleBlocks = 0;
    try {
      this.x = new WebAssembly.Instance(o.module, {}).exports;
      this.h = this.x.engine_new(sampleRate);
      this.x.engine_set_body(this.h, o.body.female, o.body.child);
    } catch (err) { this.fail(err); }
    this.port.onmessage = (e) => {
      const m = e.data || {};
      if (typeof m.telemetry === "boolean") { this.tele = m.telemetry; if (Object.keys(m).length === 1) return; }   // doesn't wake it
      if (!this.failed) { try { this.handle(m); } catch (err) { this.fail(err); } }
    };
  }

  fail(err) {
    if (this.failed) return;
    this.failed = true;
    this.port.postMessage({ type: "error", message: String(err && err.message || err) });
  }

  /* the flat block VoiceTelemetry::write_flat leaves in the engine's memory (16 scalars, then
     the arrays); the copies are transferred to the page, so nothing here is shared */
  postTelemetry() {
    const x = this.x, buf = x.memory.buffer, p = x.engine_telemetry(this.h);
    const head = new Float64Array(buf, p, 16);
    const nArtic = head[11], nPh = head[12], nOr = head[13], nScope = head[14];
    const b = new Float64Array(buf, p, 16 + nArtic + 3 * (nPh + nOr) + 2 * nScope);
    let o = 16;
    const take = (n) => Float32Array.from(b.subarray(o, (o += n)));
    const artic = take(nArtic), phAreas = take(nPh), orAreas = take(nOr), pressureRms = take(nPh + nOr), flow = take(nPh + nOr), glottalArea = take(nScope), glottalFlow = take(nScope);
    const t = { artic, phAreas, orAreas, phLen: b[0], orLen: b[1], pressureRms, flow, velumPort: b[2], glottalArea, glottalFlow,
      f0: b[3], voicing: b[4], pLung: b[5], outRms: b[6], noiseLevel: b[7], noiseNode: b[8], gate: b[9], clock: b[10], active: [] };
    this.port.postMessage({ type: "tele", t, nPh, nOr, sr: sampleRate },
      [artic.buffer, phAreas.buffer, orAreas.buffer, pressureRms.buffer, flow.buffer, glottalArea.buffer, glottalFlow.buffer]);
  }

  values() {
    return new Float64Array(this.x.memory.buffer, this.x.engine_values(this.h), 32).fill(NaN);
  }

  handle(m) {
    const x = this.x, h = this.h;
    this.asleep = false; this.silent = 0;
    if (m.plan) {
      const bytes = new Uint8Array(m.plan);
      new Uint8Array(x.memory.buffer, x.engine_records(h), bytes.length).set(bytes);
      // planned speech breathes for itself: close the chart voice's gate first, or a chart
      // voice that was cut off mid-sound (its stop message no longer gets through) would
      // keep voicing after the plan ends
      x.engine_set_gate(h, 0); this.gate = 0;
      x.engine_schedule(h, m.n, typeof m.lead === "number" ? m.lead : 0.05, 1);
      this.mute = !!m.mute; this.speaking = true;
    }
    if (m.stopPlan && this.speaking) { x.engine_stop_speech(h); this.speaking = false; }
    if (m.source || typeof m.gate === "number") {
      if (this.speaking) { x.engine_stop_speech(h); this.speaking = false; }
      this.mute = false;
    }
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
    if (this.mute) ch.fill(0);
    for (let c = 1; c < out.length; c++) out[c].set(ch);
    if (this.tele && ++this.teleBlocks >= 6) {
      this.teleBlocks = 0;
      try { this.postTelemetry(); } catch (err) { this.fail(err); return true; }
    }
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
