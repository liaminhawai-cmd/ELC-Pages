/* Mouth view (CHIMERA cutaway) in the Pronunciation Hub. Serve the repo root on 127.0.0.1:8863,
   then: node pronunciation-mouth/test/cutaway-test.js   (SHOTS=/some/dir saves screenshots) */
const { chromium } = require("playwright");
const URL = "http://127.0.0.1:8863/pronunciation.html";
const SHOTS = process.env.SHOTS || "";
let failed = 0;
const ok = (cond, msg, extra) => { console.log(`${cond ? "PASS" : "FAIL"} ${msg}${extra !== undefined ? " " + extra : ""}`); if (!cond) failed++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(browser, ctxOpts, setup) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/github\.io/, (r) => r.abort());
  if (setup) await setup(page);
  await page.goto(URL);
  await page.waitForSelector("#vowelChart .ph", { state: "attached", timeout: 30000 });
  await page.waitForFunction(() => !!window.Anatomy, null, { timeout: 30000 });   // the enhancer is in
  return { ctx, page, errors };
}
// a cheap fingerprint of what the canvas shows, and how much of it is lit
const canvasInfo = (page, id) => page.evaluate((id) => {
  const c = document.querySelector(`#${id} canvas`); if (!c || !c.width) return null;
  const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  let lit = 0, n = 0, hash = 0;
  for (let i = 0; i < d.length; i += 4 * 13) { n++; const v = d[i] + d[i + 1] + d[i + 2]; if (v > 60) lit++; hash = (hash * 31 + (v >> 3)) | 0; }
  return { lit: lit / n, hash };
}, id);
const center = async (page, sel) => { const b = await (await page.$(sel)).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

(async () => {
  const browser = await chromium.launch();

  /* ---------------- desktop ---------------- */
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1100, height: 900 } });
    await page.click('[data-tab="vow"]');
    const ready = await page.waitForFunction(() => window.MouthView && MouthView.status === "ready", null, { timeout: 30000 }).then(() => true, () => false);
    ok(ready, "opening Vowels loads the mouth view", await page.evaluate(() => MouthView.status + " " + MouthView.reason));
    ok(await page.evaluate(() => !document.getElementById("vowCut").hidden), "the mouth panel is shown beside the chart");
    ok(await page.evaluate(() => !document.querySelector("#vowelChart .anatomy-head")), "the hand-drawn head is not drawn inside the chart");
    ok(await page.evaluate(() => CHART_OFF < 20), "the chart uses (nearly) the full width", await page.evaluate(() => CHART_OFF));
    await wait(500);
    const rest = await canvasInfo(page, "vowCut");
    ok(rest && rest.lit > 0.04, "the resting mouth is drawn", rest && rest.lit.toFixed(3));
    ok((await page.textContent("#vowCut .mv-badge")).includes("mouth model"), "it is labelled as a model");
    ok(await page.evaluate(() => { const c = document.querySelector("#vowelChart canvas.mv-shadow"); if (!c || !c.width) return false;
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 0) n++; return n > 50; }),
      "a faint copy of the head sits behind the chart, facing left");
    ok(await page.evaluate(() => { const r = cutCtls.vowCut; return r && document.querySelector("#vowCut canvas").width > 0; }), "the mouth panel draws (mirrored to face left, like the chart)");
    const pc = await page.evaluate(() => { const p = document.getElementById("vowCut").getBoundingClientRect(), c = document.getElementById("vowelChart").getBoundingClientRect(), k = document.getElementById("vowelChart").closest(".vowel-wrap").getBoundingClientRect(); return { pr: Math.round(p.right), pt: Math.round(p.top), ph: Math.round(p.height), cl: Math.round(c.left), kt: Math.round(k.top), kh: Math.round(k.height), cw: Math.round(c.width), tab: Math.round(document.getElementById("tab-vow").getBoundingClientRect().width) }; });
    ok(pc.pr <= pc.cl && Math.abs(pc.pt - pc.kt) <= 1 && Math.abs(pc.ph - pc.kh) <= 1 && pc.cw >= 440, "laptop width: panel beside the chart, same top and height as its card", JSON.stringify(pc));

    const [ix, iy] = await center(page, '#vowelChart .ph[data-s="/iː/"]');
    await page.mouse.move(ix, iy); await page.mouse.down(); await wait(450);
    const iInfo = await canvasInfo(page, "vowCut");
    const iCap = await page.textContent("#vowCut .mv-cap");
    ok(/high, front/.test(iCap) && /spread/.test(iCap), "pressing /iː/: caption says high, front, spread", JSON.stringify(iCap));
    const [ax, ay] = await center(page, '#vowelChart .ph[data-s="/aː/"]');
    for (let k = 1; k <= 12; k++) { await page.mouse.move(ix + (ax - ix) * k / 12, iy + (ay - iy) * k / 12); await wait(25); }
    await wait(450);
    const aInfo = await canvasInfo(page, "vowCut");
    const aCap = await page.textContent("#vowCut .mv-cap");
    ok(aInfo.hash !== iInfo.hash, "dragging to /aː/ changes the drawing");
    ok(/low/.test(aCap) && /jaw wide open/.test(aCap), "at /aː/: caption says low, jaw wide open", JSON.stringify(aCap));
    if (SHOTS) await page.screenshot({ path: SHOTS + "/mv-desktop-drag.png" });
    await page.mouse.up(); await wait(2200);   // the sound dies away (~1.3 s), then it stops
    const f1 = await page.evaluate(() => cutCtls.vowCut.frames); await wait(500);
    const f2 = await page.evaluate(() => cutCtls.vowCut.frames);
    ok(f2 === f1, "after letting go it settles and stops drawing", `${f1} → ${f2}`);
    ok((await page.textContent("#vowCut .mv-cap")) === "Resting", "caption returns to Resting");
    const perf = await page.evaluate(() => ({ ms: cutCtls.vowCut.drawMs, glow: cutCtls.vowCut.glowOn }));
    console.log(`     drawing: ${perf.ms.toFixed(1)} ms per frame, glow ${perf.glow ? "on" : "off (slow)"}`);

    // the tap path (a short press on a chip) moves it too
    await page.click('[data-tab="dip"]');
    await page.waitForFunction(() => !document.getElementById("dipCut").hidden && cutCtls.dipCut);
    await wait(400);
    const fr0 = await page.evaluate(() => cutCtls.dipCut.frames);
    await page.click('#dipChips [data-dp="1"]');
    const caps = [];
    for (let k = 0; k < 11; k++) { await wait(130); caps.push(await page.textContent("#dipCut .mv-cap")); }   // hold, then a ~1 s glide
    const moving = new Set(caps.filter((c) => c !== "Resting"));
    const fr1 = await page.evaluate(() => cutCtls.dipCut.frames);
    ok(moving.size >= 2 && fr1 > fr0 + 10, "a diphthong chip glides the mouth through the sound", JSON.stringify(caps));

    // Simple voice → hand-drawn head again; Mouth model → back
    await page.click('[data-tab="vow"]');
    await page.click('[data-voice="simple"]');
    await wait(300);
    ok(await page.evaluate(() => document.getElementById("vowCut").hidden && !!document.querySelector("#vowelChart .anatomy-head") && CHART_OFF === 44),
      "Simple brings back the hand-drawn head and the old chart layout");
    await page.click('[data-voice="mouth"]');
    await wait(500);
    ok(await page.evaluate(() => !document.getElementById("vowCut").hidden && !document.querySelector("#vowelChart .anatomy-head")),
      "Mouth model brings the mouth view back");
    await page.click('[data-accent="us"]'); await wait(200);
    await page.mouse.move(ix, iy); await page.mouse.down(); await wait(300); await page.mouse.up();
    await page.click('[data-accent="aus"]');
    ok(errors.length === 0, "no page errors (desktop)", errors.join(" | "));
    await ctx.close();
  }

  /* ---------------- live airflow and pressure while the model sounds ---------------- */
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1100, height: 900 } });
    await page.click('[data-tab="vow"]');
    await page.waitForFunction(() => window.MouthView && MouthView.status === "ready", null, { timeout: 30000 });
    await wait(400);
    const before = await page.evaluate(() => cutCtls.vowCut.teleFrames);
    await page.$eval('#vowelChart .ph[data-s="/aː/"]', (el) => el.scrollIntoView({ block: "center" }));
    await wait(200);
    const [ax, ay] = await center(page, '#vowelChart .ph[data-s="/aː/"]');
    await page.mouse.move(ax, ay); await page.mouse.down();
    await page.waitForFunction(() => cutCtls.vowCut.teleFrames > 5, null, { timeout: 8000 }).catch(() => {});
    await wait(600);
    const during = await page.evaluate(() => ({ tf: cutCtls.vowCut.teleFrames, phys: cutCtls.vowCut.physicsOn, ms: cutCtls.vowCut.drawMs, cap: document.querySelector("#vowCut .mv-cap").textContent }));
    ok(during.tf > before + 10, "while it sounds, the view draws from the engine's own telemetry", `${before} → ${during.tf} frames`);
    ok(during.phys, "airflow and pressure are on", `${during.ms.toFixed(1)} ms per frame`);
    ok(/low/.test(during.cap), "the caption still describes the shape", JSON.stringify(during.cap));
    if (SHOTS) await (await page.$("#vowCut")).screenshot({ path: SHOTS + "/mv-physics.png" });
    await page.mouse.up();
    await wait(1600);
    const t1 = await page.evaluate(() => cutCtls.vowCut.teleFrames); await wait(400);
    const t2 = await page.evaluate(() => cutCtls.vowCut.teleFrames);
    ok(t2 === t1, "after the sound dies away the telemetry stops", `${t1} → ${t2}`);
    await page.click('[data-tab="cons"]').catch(() => page.click('[data-tab="con"]'));
    await wait(300);
    ok(errors.length === 0, "no page errors (physics)", errors.join(" | "));
    await ctx.close();
  }

  /* ---------------- consonants: the model's mouth plays the movement ---------------- */
  {
    const PROBE = require("./probe.js");
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1100, height: 900 } }, (p) => p.addInitScript(PROBE));
    await page.click('[data-tab="cons"]');
    await page.click('#tab-cons .ph[data-s="/s/"]');
    const panel = await page.waitForSelector("#consCut", { timeout: 10000 }).then(() => true, () => false);
    ok(panel, "a consonant's detail shows the mouth panel");
    await page.waitForFunction(() => window.MouthView && MouthView.status === "ready", null, { timeout: 30000 });
    const moved = await page.waitForFunction(() => typeof consCtl !== "undefined" && consCtl && consCtl.teleFrames > 10, null, { timeout: 10000 }).then(() => true, () => false);
    let loud = 0; const capsSeen = new Set();
    for (let k = 0; k < 10; k++) { loud = Math.max(loud, (await page.evaluate(() => window.__level())).peak); capsSeen.add(await page.textContent("#consCut .mv-cap")); await wait(100); }
    ok(moved, "/s/: the model's mouth plays the movement", await page.evaluate(() => typeof consCtl !== "undefined" && consCtl && consCtl.teleFrames));
    ok(loud > 0.01, "/s/: tapping it plays the model's voice", loud.toFixed(4));
    ok([...capsSeen].some((t) => /says/.test(t)), "the caption says the model is speaking", JSON.stringify([...capsSeen]));
    if (SHOTS) { await wait(150); await (await page.$("#consCut")).screenshot({ path: SHOTS + "/mv-cons-s.png" }); }
    await wait(1800);
    const fs0 = await page.evaluate(() => consCtl.teleFrames);
    await page.click("[data-cons-show]");
    let quiet = 0;
    for (let k = 0; k < 12; k++) { quiet = Math.max(quiet, (await page.evaluate(() => window.__level())).peak); await wait(100); }
    const fs1 = await page.evaluate(() => consCtl.teleFrames);
    ok(quiet < 0.003 && fs1 > fs0 + 8, "Show the movement: it moves without a sound", `peak ${quiet.toFixed(4)}, ${fs0} → ${fs1} frames`);
    ok(/silent/.test(await page.textContent("#consCut .mv-cap")), "the caption says it is silent", JSON.stringify(await page.textContent("#consCut .mv-cap")));
    await wait(2500);
    await page.click("[data-cons-hear]");
    let peak = 0;
    for (let k = 0; k < 14; k++) { peak = Math.max(peak, (await page.evaluate(() => window.__level())).peak); await wait(100); }
    ok(peak > 0.01, "Hear it again: it says it out loud", peak.toFixed(3));
    for (const [sym, place] of [["/p/", "lips"], ["/k/", "back"], ["/h/", "throat"], ["/r/", "r"], ["/tʃ/", "affricate"]]) {
      await page.click(`#tab-cons .ph[data-s="${sym}"]`);
      const f0 = await page.evaluate(() => (typeof consCtl !== "undefined" && consCtl ? consCtl.teleFrames : 0));
      const ran = await page.waitForFunction((f0) => typeof consCtl !== "undefined" && consCtl && consCtl.teleFrames > f0 + 8, f0, { timeout: 8000 }).then(() => true, () => false);
      ok(ran, `${sym} (${place}) plays too`);
      if (SHOTS && sym === "/p/") { await wait(350); await (await page.$("#consCut")).screenshot({ path: SHOTS + "/mv-cons-p.png" }); }
    }
    // after a demonstration, the chart voice still works
    await page.click('[data-tab="vow"]');
    await page.$eval('#vowelChart .ph[data-s="/iː/"]', (el) => el.scrollIntoView({ block: "center" }));
    await wait(1500);
    const [ix, iy] = await center(page, '#vowelChart .ph[data-s="/iː/"]');
    await page.mouse.move(ix, iy); await page.mouse.down();
    let vpk = 0;
    for (let k = 0; k < 8; k++) { vpk = Math.max(vpk, (await page.evaluate(() => window.__level())).peak); await wait(80); }
    await page.mouse.up();
    ok(vpk > 0.01, "after a consonant demonstration, pressing a vowel still sounds", vpk.toFixed(3));
    // Simple: the hand-drawn close-up again
    await page.click('[data-voice="simple"]');
    await page.click('[data-tab="cons"]');
    await page.click('#tab-cons .ph[data-s="/t/"]');
    await wait(400);
    ok(await page.evaluate(() => !document.getElementById("consCut") && !!document.querySelector("#detail svg")), "Simple: consonants get the hand-drawn close-up");
    ok(errors.length === 0, "no page errors (consonants)", errors.join(" | "));
    await ctx.close();
  }

  /* ---------------- wide screen: side by side ---------------- */
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1920, height: 1080 } });
    await page.click('[data-tab="vow"]');
    await page.waitForFunction(() => window.MouthView && MouthView.status === "ready", null, { timeout: 30000 });
    const pc = await page.evaluate(() => { const p = document.getElementById("vowCut").getBoundingClientRect(), c = document.getElementById("vowelChart").getBoundingClientRect(); return { pr: Math.round(p.right), cl: Math.round(c.left), pw: Math.round(p.width), cw: Math.round(c.width), tab: Math.round(document.getElementById("tab-vow").getBoundingClientRect().width) }; });
    if (pc.tab >= 960) ok(pc.pr <= pc.cl + 1 && pc.pw >= 250, "wide screen: panel beside the chart", JSON.stringify(pc));
    else console.log("     (wide screen: the tab is only " + pc.tab + " px, so it stays stacked)");
    if (SHOTS) await page.screenshot({ path: SHOTS + "/mv-wide.png" });
    ok(errors.length === 0, "no page errors (wide)", errors.join(" | "));
    await ctx.close();
  }

  /* ---------------- phone ---------------- */
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.click('[data-tab="vow"]');
    await page.waitForFunction(() => window.MouthView && MouthView.status === "ready", null, { timeout: 30000 });
    const lay = await page.evaluate(() => { const p = document.getElementById("vowCut").getBoundingClientRect(), c = document.getElementById("vowelChart").getBoundingClientRect(); return { pb: p.bottom, ct: c.top, pw: p.width }; });
    ok(lay.pb <= lay.ct + 1, "phone: panel sits above the chart", JSON.stringify(lay));
    await page.evaluate(() => document.getElementById("vowelChart").scrollIntoView({ block: "end" }));
    await wait(300);
    const vis = await page.evaluate(() => { const p = document.getElementById("vowCut").getBoundingClientRect(), c = document.getElementById("vowelChart").getBoundingClientRect(); return { pt: p.top, pb: p.bottom, ct: c.top, cb: c.bottom, vh: innerHeight }; });
    ok(vis.pt >= 0 && vis.pb <= vis.vh && vis.cb <= vis.vh + 1 && vis.ct >= vis.pb - 1, "phone: chart scrolled into view and the mouth panel is still on screen above it", JSON.stringify(vis));
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(over <= 1, "phone: no sideways scrolling", over);
    const [ux, uy] = await center(page, '#vowelChart .ph[data-s="/ʉː/"]');
    await page.mouse.move(ux, uy); await page.mouse.down(); await wait(500);
    const cap = await page.textContent("#vowCut .mv-cap");
    ok(/rounded/.test(cap), "phone: holding /ʉː/ shows rounded lips", JSON.stringify(cap));
    if (SHOTS) await page.screenshot({ path: SHOTS + "/mv-phone-hold.png" });
    await page.mouse.up();
    ok(errors.length === 0, "no page errors (phone)", errors.join(" | "));
    await ctx.close();
  }

  /* ---------------- the engine can't download → hand-drawn head ---------------- */
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1100, height: 900 } }, (p) => p.route(/chimera\.wasm/, (r) => r.abort()));
    await page.click('[data-tab="vow"]');
    await page.waitForFunction(() => window.MouthView && MouthView.status === "off", null, { timeout: 30000 }).catch(() => {});
    await wait(300);
    ok(await page.evaluate(() => document.getElementById("vowCut").hidden && !!document.querySelector("#vowelChart .anatomy-head")),
      "failed download: the hand-drawn head and old layout come back", await page.evaluate(() => MouthView.status + ": " + MouthView.reason));
    ok(errors.length === 0, "no page errors (failed download)", errors.join(" | "));
    await ctx.close();
  }

  /* ---------------- reduced motion still draws ---------------- */
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1100, height: 900 }, reducedMotion: "reduce" });
    await page.click('[data-tab="vow"]');
    await page.waitForFunction(() => window.MouthView && MouthView.status === "ready", null, { timeout: 30000 });
    const [ix, iy] = await center(page, '#vowelChart .ph[data-s="/iː/"]');
    await page.mouse.move(ix, iy); await page.mouse.down(); await wait(250);
    const a = await canvasInfo(page, "vowCut"); await wait(250);
    const b = await canvasInfo(page, "vowCut");
    ok(a && a.lit > 0.04, "reduced motion: the mouth is drawn");
    ok(a && b && Math.abs(a.lit - b.lit) < 0.02, "reduced motion: the shape snaps instead of easing");
    await page.mouse.up();
    ok(errors.length === 0, "no page errors (reduced motion)", errors.join(" | "));
    await ctx.close();
  }

  await browser.close();
  console.log(failed ? `\n${failed} CUTAWAY CHECK(S) FAILED` : "\nALL CUTAWAY CHECKS PASS");
  process.exit(failed ? 1 : 0);
})();
