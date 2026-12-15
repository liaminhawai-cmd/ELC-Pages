/* The Pronunciation Hub's mouth view: CHIMERA's side-view cutaway of the head, drawn from the
   same tongue, jaw and lip numbers the mouth-model voice is given (MouthVoice.articAt), so
   what students see is the mouth that makes the sound they hear. See HANDOVER.md.

   window.MouthView
     status        "idle" | "loading" | "ready" | "off"   (reason says why it is off)
     supported()   can this browser run it at all
     load()        instantiate the engine voice.js compiled, then add cutaway.js
     attach(panel, {crop, labels})  → a controller with the hub's face interface:
                   set(x, y) chart position · idle() · pose(articulation, words) · kick() · destroy()
     onChange(fn)  status listener

   Nothing here plays sound, collects anything or stores anything. */
(function () {
  "use strict";
  const me = document.currentScript;
  const BASE = new URL(".", me ? me.src : location.href).href;
  const VQ = me && me.src.includes("?") ? me.src.slice(me.src.indexOf("?")) : "";

  /* body cm, glottis at (0,0), lips near x 6.4: the whole tube, vocal folds to lips */
  const VOWEL_CROP = { x0: -2.4, x1: 8.9, y0: -1.3, y1: 12.4 };
  const FLAGS = { pressure: false, particles: false, grid: false, calipers: false };
  /* while the model is sounding: sound pressure lights the airway (amber), air streaks flow
     through it, and noise shows where it hisses — from the engine's own telemetry */
  const PHYSICS = { pressure: true, particles: true, grid: false, calipers: false };
  const BODY = { female: 0, child: 0 };
  const TELE_FRESH_MS = 160;
  const SLOW_MS = 9;          // average ms per frame above which the glow pass is dropped
  const EASE = 0.3;           // per 60 Hz frame, towards the target shape
  const CAPTION_PX = 30;      // strip at the bottom of the panel kept clear for the words
  const reduced = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  let status = "idle", reason = "", loadP = null, lib = null, model = null, rest = null;
  const listeners = new Set(), attached = new Set();
  const setStatus = (s, why) => {
    why = why || "";
    if (status === s && reason === why) return;
    status = s; reason = why;
    listeners.forEach((f) => { try { f(status, reason); } catch (_) {} });
  };

  function supported() {
    const M = window.MouthVoice;
    return !!(M && M.supported() && typeof ResizeObserver === "function" && document.createElement("canvas").getContext);
  }

  function addScript(src) {
    return new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = src; s.async = true;
      s.onload = ok; s.onerror = () => no(new Error("could not load " + src));
      document.head.appendChild(s);
    });
  }

  function load() {
    if (loadP) return loadP;
    if (!supported()) {
      setStatus("off", "this browser can't run it");
      loadP = Promise.reject(new Error("unsupported")); loadP.catch(() => {});
      return loadP;
    }
    setStatus("loading");
    loadP = window.MouthVoice.preload()
      .then((mod) => WebAssembly.instantiate(mod, {}))
      .then((inst) => {
        globalThis.__elcChimeraExports = inst.exports;   // cutaway.js's engine calls go here
        return window.ChimeraCutaway ? null : addScript(BASE + "cutaway.js" + VQ);
      })
      .then(() => {
        lib = window.ChimeraCutaway;
        if (!lib) throw new Error("cutaway.js did not define ChimeraCutaway");
        model = new lib.VoiceModel(BODY, 48000);
        rest = Object.assign({}, lib.NEUTRAL);
        setStatus("ready");
        attached.forEach((c) => c.kick());
      });
    loadP.catch(() => {
      const M = window.MouthVoice;
      setStatus("off", M && M.status === "off" && M.reason ? M.reason : "it did not start");
    });
    return loadP;
  }

  /* words for the shape, for the caption and screen readers (chart x: 0 front … 100 back,
     y: 0 close … 100 open; lip and jaw numbers are the engine's own units) */
  function describe(at, a) {
    if (!a) return "Resting";
    const parts = [];
    if (at) {
      const hi = at.y < 22 ? "high" : at.y < 45 ? "fairly high" : at.y < 70 ? "fairly low" : "low";
      const fr = at.x < 30 ? "front" : at.x < 65 ? "middle" : "back";
      parts.push(`Tongue ${hi}, ${fr}`);
    }
    parts.push(a.lipWidth <= 0.25 || a.lipProt >= 0.9 ? "lips rounded" : a.lipWidth >= 0.8 ? "lips spread" : a.lipProt >= 0.3 ? "lips a little rounded" : "lips relaxed");
    parts.push(a.jaw < 0.45 ? "jaw nearly closed" : a.jaw < 0.9 ? "jaw a little open" : a.jaw < 1.3 ? "jaw half open" : "jaw wide open");
    return parts.join(" · ");
  }

  function attach(panel, opts) {
    opts = opts || {};
    const crop = opts.crop || VOWEL_CROP;
    panel.classList.add("mv");
    panel.setAttribute("role", "img");
    panel.innerHTML =
      `<canvas aria-hidden="true"></canvas>` +
      `<span class="mv-badge" title="A computer model of a mouth and throat (CHIMERA), not a real person">mouth model</span>` +
      `<span class="mv-cap" aria-hidden="true"></span>`;
    const canvas = panel.querySelector("canvas"), cap = panel.querySelector(".mv-cap");
    const ctx = canvas.getContext("2d");
    let r = null, glow = null, w = 0, h = 0, dpr = 1, raf = 0, last = 0, settledAt = 0;
    let cur = null, tgt = null, at = null, speaking = false, words = null;
    let ema = 0, frames = 0, useGlow = true, dead = false;
    let lastTele = null, teleAt = 0, teleFrames = 0, physics = true, visible = false, unsubTele = null, slowFrames = 0;

    /* telemetry arrives only while the mouth model sounds, and only for a panel on screen */
    function onTele(m) {
      if (dead || !visible || !lib || !model) return;
      if ((m.nPh !== model.nPh || m.nOr !== model.nOr) && m.sr) {
        // the voice runs at the audio device's rate; the drawing's airway must have the same sections
        const old = model;
        model = new lib.VoiceModel(BODY, m.sr);
        try { old.dispose(); } catch (_) {}
      }
      lastTele = { type: "telemetry", t: m.t, load: 0, body: BODY, nPh: m.nPh, nOr: m.nOr, beatStep: -1 };
      teleAt = performance.now();
      ctl.kick();
    }
    function setVisible(v) {
      visible = v;
      const M = window.MouthVoice;
      if (v && !unsubTele && M && M.onTelemetry) unsubTele = M.onTelemetry(onTele);
      else if (!v && unsubTele) { unsubTele(); unsubTele = null; lastTele = null; }
    }

    /* fit the crop box (body cm) into the panel, leaving the bottom strip for the caption */
    function place() {
      r.resize(w, h);
      const pad = 6, top = 14, cw = crop.x1 - crop.x0, ch = crop.y1 - crop.y0, room = h - top - pad - CAPTION_PX;
      const s = Math.max(1, Math.min((w - 2 * pad) / cw, room / ch));
      r.scale = s;
      r.ox = (w - cw * s) / 2 - crop.x0 * s;
      r.oy = top + (room - ch * s) / 2 + crop.y1 * s;
    }
    function fit() {
      const b = panel.getBoundingClientRect();
      w = b.width; h = b.height;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      if (r) place();
    }
    const ro = new ResizeObserver(() => { fit(); ctl.kick(); });
    ro.observe(panel);
    /* the engine downloads only once a panel is actually on screen (its tab is open) */
    const io = typeof IntersectionObserver === "function"
      ? new IntersectionObserver((es) => {
          const on = es.some((e) => e.isIntersecting);
          setVisible(on);
          if (on && status === "idle") load();
        })
      : null;
    if (!io) setVisible(true);
    if (io) io.observe(panel);

    function caption() {
      const text = status === "ready" ? (words || describe(at, tgt)) : status === "loading" || status === "idle" ? "Loading the mouth model…" : "";
      cap.textContent = text;
      panel.setAttribute("aria-label", "Mouth model, side view. " + (text || "Resting"));
    }

    function labels(f) {
      if (opts.labels === false) return;
      // anchored to the anatomy, but always kept inside the panel and above the caption
      const put = (text, p, dx, dy, align) => {
        const tw = ctx.measureText(text).width;
        let x = r.X(p) + dx;
        let left = align === "center" ? x - tw / 2 : x;
        left = Math.max(4, Math.min(w - 4 - tw, left));
        const y = Math.max(8, Math.min(h - CAPTION_PX - 4, r.Y(p) + dy));
        ctx.textAlign = "left";
        ctx.fillText(text, left, y);
      };
      const mid = (pts) => pts[Math.floor(pts.length / 2)];
      ctx.save();
      ctx.font = "600 11px system-ui, -apple-system, Segoe UI, sans-serif";
      ctx.fillStyle = "rgba(196, 228, 255, 0.82)";
      ctx.textBaseline = "middle";
      const ul = f.upperLip[f.upperLip.length >> 1], ll = f.lowerLip[f.lowerLip.length >> 1];
      put("lips", { x: Math.max(ul.x, ll.x), y: (ul.y + ll.y) / 2 }, 8, 0, "left");
      put("tongue", f.tongueCenter, 0, 2, "center");
      put("soft palate", mid(f.velum), 0, -11, "center");
      put("jaw", mid(f.jawBone), 0, 13, "center");
      put("vocal folds", f.glottis, 10, 0, "left");
      ctx.restore();
    }

    function frame(now) {
      raf = 0;
      if (dead || !lib || !model || w < 8 || h < 8) return;
      if (!r) { r = new lib.AnatomyRenderer(); glow = new lib.Glow(); place(); }
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
      last = now;
      // while the model sounds, draw the mouth the engine actually has (exact sync with the
      // sound, its own articulator dynamics included); otherwise ease towards the target shape
      const tele = lastTele && physics && now - teleAt < TELE_FRESH_MS ? lastTele : null;
      let move = 0;
      if (tele) {
        const a = lib.VoiceModel.articFromArray(tele.t.artic);
        if (!cur) cur = a; else Object.assign(cur, a);
      } else {
        const goal = tgt || rest;
        if (!cur) cur = Object.assign({}, goal);
        const k = reduced() ? 1 : 1 - Math.pow(1 - EASE, dt * 60);
        for (const key in goal) {
          const d = goal[key] - cur[key];
          cur[key] += d * k;
          if (Math.abs(d) > move) move = Math.abs(d);
        }
      }
      const t0 = performance.now();
      const f = model.frame(cur);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      r.draw(ctx, model, f, cur, tele, tele ? PHYSICS : FLAGS, { hover: null, drag: null, showHandles: false, dt, formants: [], slots: [], info: [] });
      labels(f);
      if (useGlow) glow.apply(canvas, ctx, dpr);
      const ms = performance.now() - t0;
      ema = frames++ ? ema * 0.85 + ms * 0.15 : ms;
      if (tele) teleFrames++;
      // slow device: first drop the halo, then the moving air (the shape is what matters)
      if (useGlow && frames > 12 && ema > SLOW_MS) useGlow = false;
      else if (!useGlow && physics && tele && ema > SLOW_MS * 1.6 && ++slowFrames > 20) physics = false;
      // keep going while the shape is moving, held or sounding, and a moment after so the afterglow fades
      if (move > 0.002 || speaking || tele) settledAt = now;
      if (now - settledAt < 350) raf = requestAnimationFrame(frame);
      else last = 0;
    }

    const ctl = {
      set(x, y) {
        const M = window.MouthVoice;
        if (!M) return;
        tgt = M.articAt(x, y); at = { x, y }; words = null; speaking = true;
        caption(); ctl.kick();
      },
      idle() { tgt = null; at = null; words = null; speaking = false; caption(); ctl.kick(); },
      pose(articulation, text) {
        tgt = Object.assign({}, rest || {}, articulation); at = null; words = text || null; speaking = true;
        caption(); ctl.kick();
      },
      kick() { if (!raf && !dead) { settledAt = performance.now(); raf = requestAnimationFrame(frame); } },
      destroy() {
        dead = true; ro.disconnect(); if (io) io.disconnect(); setVisible(false);
        attached.delete(ctl); listeners.delete(onStatus);
        if (raf) cancelAnimationFrame(raf); raf = 0;
      },
      get panel() { return panel; },
      get glowOn() { return useGlow; },
      get drawMs() { return ema; },
      get frames() { return frames; },
      get teleFrames() { return teleFrames; },
      get physicsOn() { return physics; },
    };
    const onStatus = () => { caption(); ctl.kick(); };
    attached.add(ctl);
    listeners.add(onStatus);
    fit();
    caption();
    return ctl;
  }

  window.MouthView = {
    get status() { return status; },
    get reason() { return reason; },
    supported, load, attach, describe,
    onChange(fn) { listeners.add(fn); },
    VOWEL_CROP,
  };
})();
