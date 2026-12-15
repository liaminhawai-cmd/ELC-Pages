const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.goto("http://127.0.0.1:8863/pronunciation-mouth/README.md");
  const r = await p.evaluate(async () => {
    const mod = await WebAssembly.compile(await (await fetch("/pronunciation-mouth/chimera.wasm")).arrayBuffer());
    const inst = await WebAssembly.instantiate(mod, {});
    globalThis.__elcChimeraExports = inst.exports;
    await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "/pronunciation-mouth/cutaway.js"; s.onload = ok; s.onerror = no; document.head.append(s); });
    const C = window.ChimeraCutaway;
    const m = new C.VoiceModel({ female: 0, child: 0 }, 48000);
    const c = document.createElement("canvas"); c.width = 300; c.height = 300; document.body.append(c);
    const ctx = c.getContext("2d"); const r = new C.AnatomyRenderer(); r.resize(300, 300);
    const a = { ...C.NEUTRAL }; const f = m.frame(a);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 300, 300);
    r.draw(ctx, m, f, a, null, { pressure: false, particles: false, grid: false, calipers: false }, { hover: null, drag: null, showHandles: false, dt: 1 / 60, formants: [], slots: [], info: [] });
    const d = ctx.getImageData(0, 0, 300, 300).data; let lit = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
    return { keys: Object.keys(C), artic: C.ARTIC_KEYS.length, vowels: m.vowels.length, lit };
  });
  console.log(JSON.stringify(r), errs.length ? errs : "no page errors");
  await b.close();
})();
