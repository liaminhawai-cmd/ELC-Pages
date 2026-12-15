/* ============================================================
   Pronunciation Hub — the mouth-model voice.

   CHIMERA (github.com/jamesondh/chimera-vocal-synth, MIT licence: see
   LICENSE-CHIMERA.txt) simulates air moving through a model of a human
   airway: lungs, vocal folds, throat, tongue, jaw and lips. This file tells
   it where the tongue, jaw and lips are; the physics makes the sound. It
   replaces the hub's simple buzz-through-filters synth for the press-and-drag
   vowel charts, and the simple synth stays as the fallback.

   From a point on the vowel chart to a mouth shape: each of the engine's
   vowels below was fitted (by the engine's own calibration) so the model's
   resonances match measured formants — Hillenbrand, Getty, Clark & Wheeler
   (1995), American English men, for the English vowels. Between them, the
   mouth shape is a blend of the nearest fitted vowels (inverse-distance
   weighting on the chart), and the formants follow from the physics.
   Two additions: a close central rounded /ʉ/ (the Aussie and Kiwi "food"
   vowel) built from /ɨ/'s tongue and /u/'s lips, and the r-coloured /ɝ/,
   which only joins on the US chart so the other accents' NURSE vowel stays
   non-rhotic.

   Nothing here is required: with no AudioWorklet or WebAssembly, a failed
   download, or a device too slow to keep up, the hub plays its simple synth.
   ============================================================ */
(() => {
  "use strict";
  const me = document.currentScript;
  const BASE = new URL(".", me ? me.src : location.href).href;
  const VQ = me && me.src.includes("?") ? me.src.slice(me.src.indexOf("?")) : "";

  /* DATA START — the engine's fitted vowels for the adult male body, written by
     build/make-voice.mjs from chimera.wasm's own catalogue. Don't edit by hand. */
  const DATA = {"keys":["jaw","tbX","tbY","ttX","ttY","ttCurl","root","lipAp","lipProt","lipWidth","labiodental","velum","larynx","epilarynx","ventricular","lateral","dorsum"],"anchors":[{"k":"i","b":0,"h":0,"v":[0.413,3.683,7.739,6.545,7.288,0,0.514,1.046,0,1,0,-0.15,0.798,0,0,0,0]},{"k":"ɪ","b":0.15,"h":0.2,"v":[0.575,3.637,7.419,6.472,7.032,0,-0.001,1.154,0,1,0,-0.15,0.357,0,0,0,0]},{"k":"e","b":0.05,"h":0.3,"v":[0.745,3.6,7.236,6.396,6.817,0,0.269,1.315,0,1,0,-0.15,0.506,0,0,0,0]},{"k":"ɛ","b":0.1,"h":0.55,"v":[1.041,3.403,6.556,6.218,6.32,0,0.048,1.519,0,1,0,-0.15,0.379,0,0,0,0]},{"k":"æ","b":0.15,"h":0.8,"v":[1.516,3.373,6.016,6.002,5.726,0.002,-0.16,1.875,0,1,0,-0.15,0.328,0,0,0,0]},{"k":"ə","b":0.5,"h":0.5,"v":[0.505,2.944,6.685,6.29,6.837,0,0.421,0.323,0.352,0.533,0,-0.15,0.149,0,0,0,0]},{"k":"ɐ","b":0.5,"h":0.8,"v":[1.394,2.374,6.055,5.757,5.841,0.001,0.136,1.042,0,0.722,0,-0.15,-0.013,0,0,0,0]},{"k":"ʌ","b":0.7,"h":0.6,"v":[1.022,1.955,6.23,5.791,6.227,0.002,0.212,0.76,0,0.607,0,-0.15,0.053,0,0,0,0]},{"k":"ɑ","b":0.85,"h":1,"v":[1.685,2.022,5.692,5.519,5.466,0,-0.354,2,0,1,0,-0.15,0.217,0,0,0,0]},{"k":"ɒ","b":1,"h":0.9,"v":[1.534,1.365,5.824,5.392,5.64,0,-0.221,0.965,0.349,0.483,0,-0.15,-0.047,0,0,0,0]},{"k":"ɔ","b":1,"h":0.65,"v":[1.182,1.501,6.115,5.588,6.043,0,-0.328,0.844,0.31,0.539,0,-0.15,0.175,0,0,0,0]},{"k":"o","b":1,"h":0.35,"v":[0.668,1.519,6.592,5.801,6.66,0,0.227,0.405,0.597,0.027,0,-0.15,0.061,0,0,0,0]},{"k":"ʊ","b":0.85,"h":0.2,"v":[0.516,2.317,7.139,6.098,6.987,0,0.478,0.44,1.228,0.199,0,-0.15,0.425,0,0,0,0]},{"k":"u","b":1,"h":0,"v":[0.203,2.419,7.428,6.239,7.369,0,0.402,0.291,1.4,0.065,0,-0.15,0.252,0,0,0,0]},{"k":"ʉ","b":0.5,"h":0,"v":[0.184,2.941,7.71,6.4,7.491,0.003,0.663,0.291,1.4,0.065,0,-0.15,0.243,0,0,0,0]}],"rhotic":{"k":"ɝ","b":0.5,"h":0.45,"v":[0.976,2.727,7.285,5.642,8.632,1,-0.9,0.654,0.592,0.347,0,-0.15,-0.921,0,0,0,0]}};
  /* DATA END */

  const BODY = { female: 0, child: 0 };   // the adult male body: the closest of the engine's voices to real speakers so far
  const F0_START = 145, F0_REST = 125;    // Hz: a slight fall, at the teacher's pitch (her recordings: ~115–150 Hz)
  const GAIN = 0.35;

  let status = "idle", reason = "", wasm = null, loadP = null, nodeP = null, nodeCtx = null, node = null, hpf = null;
  /* the model's voiceless stops come out with a low thump the teacher's recordings don't have;
     a 300 Hz high-pass while saying /p t k tʃ/ matches her spectrum (measured), off otherwise */
  const setHighpass = (ctx, hz) => { if (hpf) hpf.frequency.setValueAtTime(hz || 10, ctx.currentTime); };
  let owner = 0, rhotic = false, strikes = 0;
  const listeners = new Set();
  const setStatus = (s, why) => { status = s; reason = why || ""; listeners.forEach((f) => { try { f(status, reason); } catch (_) {} }); };

  function supported() {
    return typeof WebAssembly === "object" && typeof AudioWorkletNode === "function" && window.isSecureContext !== false;
  }

  /* chart x: 0 front … 100 back · y: 0 close … 100 open */
  function articAt(x, y) {
    const b = x / 100, h = y / 100, set = rhotic ? DATA.anchors.concat([DATA.rhotic]) : DATA.anchors;
    const w = new Array(set.length);
    let sw = 0;
    for (let i = 0; i < set.length; i++) {
      const d = Math.hypot(set[i].b - b, set[i].h - h);
      if (d < 1e-4) return Object.fromEntries(DATA.keys.map((k, j) => [k, set[i].v[j]]));
      w[i] = 1 / (d * d * d); sw += w[i];
    }
    const out = {};
    DATA.keys.forEach((k, j) => { let s = 0; for (let i = 0; i < set.length; i++) s += w[i] * set[i].v[j]; out[k] = s / sw; });
    return out;
  }

  function preload() {
    if (loadP) return loadP;
    if (!supported()) { setStatus("off", "this browser can't run it"); loadP = Promise.reject(new Error("unsupported")); loadP.catch(() => {}); return loadP; }
    setStatus("loading");
    loadP = fetch(BASE + "chimera.wasm" + VQ)
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); })
      .then((bytes) => WebAssembly.compile(bytes))
      .then((m) => { wasm = m; if (status === "loading") setStatus("ready"); return m; });
    loadP.catch(() => giveUp("it did not download"));
    return loadP;
  }

  function giveUp(why) {
    if (status === "off") return;
    if (node) { try { node.disconnect(); } catch (_) {} }
    node = null;
    setStatus("off", why);
  }

  const teleFns = new Set();     // the mouth view's telemetry listeners
  function fromWorklet(m) {
    if (m.type === "tele") { teleFns.forEach((f) => { try { f(m); } catch (_) {} }); return; }
    if (m.type === "error") giveUp("it stopped working");
    else if (m.type === "load") {
      strikes = m.load > 0.9 ? strikes + 1 : 0;
      if (strikes >= 3) giveUp("this device is too slow for it");
    }
  }

  function ensureNode(ctx) {
    if (status === "off") return Promise.reject(new Error(reason));
    if (nodeP && nodeCtx === ctx) return nodeP;
    nodeCtx = ctx;
    nodeP = preload()
      .then(() => ctx.audioWorklet.addModule(BASE + "worklet.js" + VQ))
      .then(() => {
        const n = new AudioWorkletNode(ctx, "elc-mouth", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { module: wasm, body: BODY } });
        const g = ctx.createGain();
        g.gain.value = GAIN;
        hpf = ctx.createBiquadFilter();
        hpf.type = "highpass"; hpf.frequency.value = 10; hpf.Q.value = Math.SQRT1_2;
        n.connect(hpf).connect(g).connect(ctx.destination);
        n.port.onmessage = (e) => fromWorklet(e.data);
        n.onprocessorerror = () => giveUp("it stopped working");
        if (teleFns.size) n.port.postMessage({ telemetry: true });
        node = n;
        return n;
      });
    nodeP.catch(() => giveUp("it did not start"));
    return nodeP;
  }

  /* A voice with the same three calls as the hub's simple synth. `fallback` makes a simple-synth
     voice: it takes over this press if the mouth model can't start. */
  function voice(ctx, fallback) {
    if (status === "off" || !supported()) return null;
    const mine = ++owner, queue = [];
    let live = null, fb = null, last = null, started = false, stopped = false, raf = 0, gliding = null;
    const send = (m) => { if (mine !== owner || fb) return; if (live) live.port.postMessage(m); else queue.push(m); };
    const takeOver = () => {
      if (fb || !fallback || mine !== owner) return;
      queue.length = 0;
      fb = fallback();
      const left = gliding ? gliding.end - performance.now() : 0;
      if (gliding && left > 30 && last) fb.glide(last[0], last[1], gliding.x, gliding.y, left);
      else if (last) fb.set(last[0], last[1], 0.001);
      if (stopped) fb.stop();
    };
    /* the model can stop in the middle of a press (an engine error, or a device too slow
       for it): this press carries on with the simple synth */
    const quit = (s) => { if (s === "off") takeOver(); };
    listeners.add(quit);
    ensureNode(ctx).then((n) => { if (mine !== owner) return; live = n; queue.splice(0).forEach((m) => n.port.postMessage(m)); }, takeOver);
    const start = () => {
      if (started) return;
      started = true;
      setHighpass(ctx, 0);
      send({ source: { f0: F0_START, glide: 0.02, voiced: true }, gate: 1 });
      setTimeout(() => send({ source: { f0: F0_REST, glide: 0.5 } }), 90);
    };
    return {
      set(x, y) {
        last = [x, y];
        if (fb) return fb.set(x, y);
        send({ artic: articAt(x, y) });
        start();
      },
      glide(x0, y0, x1, y1, ms) {
        if (fb) return fb.glide(x0, y0, x1, y1, ms);
        this.set(x0, y0);
        gliding = { x: x1, y: y1, end: performance.now() + ms };
        const t0 = performance.now(), ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);   // the same easing as the flying dot
        const step = () => {
          if (mine !== owner || fb || stopped) return;
          const k = Math.min(1, (performance.now() - t0) / ms), e = ease(k);
          last = [x0 + (x1 - x0) * e, y0 + (y1 - y0) * e];
          send({ artic: articAt(last[0], last[1]) });
          if (k < 1) raf = requestAnimationFrame(step);
          else gliding = null;
        };
        raf = requestAnimationFrame(step);
      },
      stop() {
        stopped = true;
        gliding = null;
        cancelAnimationFrame(raf);
        listeners.delete(quit);
        if (fb) return fb.stop();
        send({ gate: 0 });
      },
    };
  }

  /* Speak a planned utterance (from MouthView.plan): the mouth view shows it move. Muted is
     for demonstrating a sound whose teacher recording is the real sound. Resolves when done. */
  function say(ctx, planned, opts) {
    if (status === "off" || !supported()) return Promise.reject(new Error(reason || "off"));
    ++owner;                         // a chart voice still holding on lets go
    const muted = !!(opts && opts.muted);
    return ensureNode(ctx).then((n) => {
      setHighpass(ctx, opts && opts.highpass);
      const copy = planned.records.slice(0);
      n.port.postMessage({ plan: copy, n: planned.n, lead: 0.05, mute: muted }, [copy]);
      return new Promise((ok) => setTimeout(ok, (planned.end + 0.08) * 1000));
    });
  }
  function hush() { if (node) node.port.postMessage({ stopPlan: true }); }

  window.MouthVoice = {
    get status() { return status; },
    get reason() { return reason; },
    supported,
    preload,
    voice,
    say,
    hush,
    articAt,
    setAccent(key) { rhotic = key === "us"; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /* the mouth view listens to what the airway is doing while the model sounds */
    onTelemetry(fn) {
      teleFns.add(fn);
      if (teleFns.size === 1 && node) node.port.postMessage({ telemetry: true });
      return () => {
        if (teleFns.delete(fn) && !teleFns.size && node) node.port.postMessage({ telemetry: false });
      };
    },
  };
  if (!supported()) setStatus("off", "this browser can't run it");
})();
