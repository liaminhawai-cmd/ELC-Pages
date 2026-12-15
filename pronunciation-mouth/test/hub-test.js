const { chromium } = require("playwright");
const URL = "http://127.0.0.1:8863/pronunciation.html";
const fails = [];
const ok = (c, l) => { console.log((c ? "PASS " : "FAIL ") + l); if (!c) fails.push(l); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Before any page script: tee everything that reaches the speakers into an analyser, count
   AudioWorkletNodes and messages to them. Test-only; nothing like this is in the page. */
const PROBE = () => {
  const orig = AudioNode.prototype.connect;
  window.__ans = [];
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = orig.call(this, dest, ...rest);
    try {
      if (dest instanceof AudioDestinationNode) {
        const ctx = this.context;
        if (!ctx.__an) {
          ctx.__an = ctx.createAnalyser(); ctx.__an.fftSize = 2048;
          const z = ctx.createGain(); z.gain.value = 0; orig.call(ctx.__an, z); orig.call(z, ctx.destination);
          window.__ans.push(ctx.__an);
        }
        orig.call(this, ctx.__an);
      }
    } catch (e) {}
    return r;
  };
  window.__level = () => { let m = 0, s = 0, n = 0; for (const an of window.__ans) { const a = new Float32Array(an.fftSize); an.getFloatTimeDomainData(a); for (const v of a) { m = Math.max(m, Math.abs(v)); s += v * v; n++; } } return { peak: m, rms: n ? Math.sqrt(s / n) : 0 }; };
  if (window.AudioWorkletNode) {
    const AWN = window.AudioWorkletNode;
    window.__wn = [];
    window.AudioWorkletNode = class extends AWN { constructor(...a) { super(...a); window.__wn.push(this); const post = this.port.postMessage.bind(this.port); this.__posts = 0; this.port.postMessage = (m) => { this.__posts++; return post(m); }; } };
  }
};

async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [], external = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") (/Failed to load resource|ERR_|github\.io/.test(m.text()) ? external : errors).push(m.text()); });
  await page.addInitScript(PROBE);
  if (opts.init) await page.addInitScript(opts.init, opts.initArg);
  if (opts.route) await page.route(opts.route[0], opts.route[1]);
  await page.goto(URL);
  await page.waitForSelector("#vowelChart", { state: "attached" });
  await page.waitForFunction(() => document.querySelector("[data-voicebar] button"));
  return { page, ctx, errors, external };
}
async function chartPoint(page, id, fx, fy) {
  // bring the chart's section (mouth panel + chart) up under the top bar, as a student would
  await page.locator("#" + id).evaluate((el) => {
    const st = el.closest(".stage") || el;
    const tb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--topbar-h")) || 0;
    window.scrollBy(0, st.getBoundingClientRect().top - tb - 6);
  });
  const b = await page.locator("#" + id).boundingBox();
  return { x: b.x + b.width * fx, y: b.y + b.height * fy };
}
/* press, hold `holdMs` (sampling the output), drag, release; returns levels */
async function pressHold(page, id, from, to, holdMs = 900) {
  const a = await chartPoint(page, id, ...from), b = await chartPoint(page, id, ...to);
  await page.mouse.move(a.x, a.y);
  const t0 = Date.now();
  await page.mouse.down();
  let first = null, maxRms = 0, maxPeak = 0;
  while (Date.now() - t0 < holdMs) {
    const l = await page.evaluate(() => window.__level());
    if (first === null && l.peak > 0.01) first = Date.now() - t0;
    maxRms = Math.max(maxRms, l.rms); maxPeak = Math.max(maxPeak, l.peak);
    await sleep(40);
  }
  for (let i = 1; i <= 12; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / 12, a.y + (b.y - a.y) * i / 12); await sleep(30); }
  const during = await page.evaluate(() => window.__level());
  await page.mouse.up();
  await sleep(700);
  const after = await page.evaluate(() => window.__level());
  return { first, maxRms, maxPeak, during, after };
}

(async () => {
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });

  // ---- the normal path
  let { page, errors, external } = await open(browser);
  ok(await page.evaluate(() => !!window.MouthVoice && MouthVoice.status === "idle"), "voice.js loaded; the mouth model waits until a chart is opened");
  const bar = await page.$$eval("#tab-vow [data-voicebar] button", (bs) => bs.map((b) => b.textContent + (b.classList.contains("on") ? "*" : "")));
  ok(bar.join("|") === "Mouth model*|Simple", "voice switch on the Vowels tab: " + bar.join(" | "));
  await page.click('[data-tab="vow"]');
  await page.waitForFunction(() => MouthVoice.status !== "loading" && MouthVoice.status !== "idle", null, { timeout: 15000 });
  ok(await page.evaluate(() => MouthVoice.status) === "ready", "opening Vowels downloads and compiles the engine (status " + await page.evaluate(() => MouthVoice.status) + ")");
  let r = await pressHold(page, "vowelChart", [0.12, 0.1], [0.85, 0.85]);
  console.log(`  mouth model: first sound after ${r.first} ms, loudest rms ${r.maxRms.toFixed(3)} peak ${r.maxPeak.toFixed(3)}, while dragging peak ${r.during.peak.toFixed(3)}, 0.7 s after release peak ${r.after.peak.toFixed(4)}`);
  ok(r.first !== null && r.maxPeak > 0.05, "press-and-hold on the vowel chart sounds");
  ok(r.during.peak > 0.02, "it keeps sounding while you drag");
  ok(r.after.peak < 0.005, "it stops after you let go");
  const nodes = await page.evaluate(() => (window.__wn || []).map((n) => n.__posts));
  ok(nodes.length === 1 && nodes[0] > 5, "one mouth-model audio node, driven by " + nodes[0] + " messages");
  const mouthRms = r.maxRms;
  r = await pressHold(page, "vowelChart", [0.5, 0.5], [0.2, 0.2], 500);
  ok(r.first !== null && r.first < 400, `second press sounds quickly (${r.first} ms)`);
  ok(await page.evaluate(() => MouthVoice.status) === "ready", "no fallback on this machine (status " + await page.evaluate(() => MouthVoice.status) + ")");

  // accents
  const before = await page.evaluate(() => JSON.stringify(MouthVoice.articAt(48, 44)));
  await page.click('#tab-vow [data-accent="us"]');
  const after = await page.evaluate(() => JSON.stringify(MouthVoice.articAt(48, 44)));
  ok(before !== after, "choosing US brings in the r-coloured /ɝ/ near the middle of the chart");
  await page.click('#tab-vow [data-accent="aus"]');
  ok(await page.evaluate(() => JSON.stringify(MouthVoice.articAt(48, 44))) === before, "back to Aussie: non-rhotic again");

  // diphthongs
  await page.click('[data-tab="dip"]');
  r = await pressHold(page, "dipChart", [0.4, 0.85], [0.15, 0.15], 500);
  ok(r.maxPeak > 0.05, "press-and-drag on the diphthong chart sounds");

  // Simple
  await page.click('[data-tab="vow"]');
  await page.click('#tab-vow [data-voice="simple"]');
  const postsBefore = await page.evaluate(() => window.__wn[0].__posts);
  r = await pressHold(page, "vowelChart", [0.12, 0.1], [0.85, 0.85]);
  const postsAfter = await page.evaluate(() => window.__wn[0].__posts);
  ok(r.maxPeak > 0.05 && postsAfter === postsBefore, "Simple plays the old synth and leaves the mouth model alone");
  console.log(`  loudness: mouth model rms ${mouthRms.toFixed(3)} vs simple rms ${r.maxRms.toFixed(3)} (${(20 * Math.log10(mouthRms / r.maxRms)).toFixed(1)} dB)`);
  ok(await page.evaluate(() => localStorage.getItem("elc_pron_voice")) === "simple", "the choice is remembered on this device");
  await page.reload(); await page.waitForSelector("#vowelChart", { state: "attached" });
  ok((await page.$$eval("#tab-vow [data-voicebar] button.on", (b) => b.map((x) => x.textContent))).join() === "Simple", "after a reload the switch still says Simple");
  await page.click('[data-tab="vow"]');
  await page.click('#tab-vow [data-voice="mouth"]');
  ok(errors.length === 0, "no page errors on the normal path " + (errors[0] || ""));
  console.log("  (blocked outside requests, expected here: " + external.length + ")");
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/hub-vowels.png", clip: { x: 0, y: 0, width: 1280, height: 620 } });
  await page.context().close();

  // ---- the engine can't download
  ({ page, errors } = await open(browser, { route: ["**/chimera.wasm*", (rt) => rt.fulfill({ status: 404, body: "" })] }));
  await page.click('[data-tab="vow"]');
  await page.waitForFunction(() => MouthVoice.status === "off", null, { timeout: 10000 });
  const note = await page.$eval("#tab-vow [data-voicebar]", (e) => e.textContent);
  ok(/off: it did not download/.test(note) && await page.$eval('#tab-vow [data-voice="mouth"]', (b) => b.disabled), "a failed download says so and the switch can't choose it: " + note);
  r = await pressHold(page, "vowelChart", [0.12, 0.1], [0.85, 0.85], 500);
  console.log(`  fallback level: first ${r.first} ms, rms ${r.maxRms.toFixed(3)}, peak ${r.maxPeak.toFixed(3)}`);
  ok(r.maxPeak > 0.01, "the simple synth plays instead");
  ok(errors.length === 0, "no page errors when the download fails " + (errors[0] || ""));
  await page.context().close();

  // ---- a browser without AudioWorklet
  ({ page, errors } = await open(browser, { init: () => { delete window.AudioWorkletNode; } }));
  ok(await page.evaluate(() => MouthVoice.status) === "off", "no AudioWorklet: off from the start (" + await page.evaluate(() => MouthVoice.reason) + ")");
  await page.click('[data-tab="vow"]');
  r = await pressHold(page, "vowelChart", [0.12, 0.1], [0.85, 0.85], 500);
  console.log(`  fallback level: first ${r.first} ms, rms ${r.maxRms.toFixed(3)}, peak ${r.maxPeak.toFixed(3)}`);
  ok(r.maxPeak > 0.01, "the simple synth plays instead");
  ok(errors.length === 0, "no page errors without AudioWorklet " + (errors[0] || ""));
  await page.context().close();

  // ---- the model stops in the middle of a press: too slow, or an engine error
  for (const [label, inject, why] of [
    ["too slow", "if (++this.__n > 60 && this.__n % 4 === 0) this.port.postMessage({ type: 'load', load: 5 });", "this device is too slow for it"],
    ["engine error", "if (++this.__n > 60) throw new Error('test: engine broke');", "it stopped working"],
  ]) {
    // Playwright can't intercept AudioWorklet module requests, so load a patched copy from a Blob
    ({ page, errors } = await open(browser, { initArg: inject, init: (inject) => {
      const add = AudioWorklet.prototype.addModule;
      AudioWorklet.prototype.addModule = async function (url, o) {
        if (!String(url).includes("pronunciation-mouth/worklet.js")) return add.call(this, url, o);
        const src = await (await fetch(url)).text();
        const patched = src.replace("process(_inputs, outputs) {", "process(_inputs, outputs) {\n    this.__n = this.__n || 0; if (!this.asleep && !this.failed) { try { " + inject + " } catch (e) { this.fail(e); return true; } }");
        if (patched === src) throw new Error("test patch did not apply");
        return add.call(this, URL.createObjectURL(new Blob([patched], { type: "text/javascript" })), o);
      };
    } }));
    await page.click('[data-tab="vow"]');
    await page.waitForFunction(() => MouthVoice.status === "ready", null, { timeout: 15000 });
    const a = await chartPoint(page, "vowelChart", 0.5, 0.5);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.waitForFunction(() => MouthVoice.status === "off", null, { timeout: 8000 }).catch(() => {});
    const status = await page.evaluate(() => [MouthVoice.status, MouthVoice.reason]);
    await sleep(250);
    let lvl = 0; for (let i = 0; i < 8; i++) { lvl = Math.max(lvl, (await page.evaluate(() => window.__level())).peak); await sleep(40); }
    await page.mouse.up();
    ok(status[0] === "off" && status[1] === why, `${label} mid-press: the mouth model turns itself off (${status.join(": ")})`);
    ok(lvl > 0.01, `${label} mid-press: the same press carries on with the simple synth (peak ${lvl.toFixed(3)})`);
    ok(errors.length === 0, `${label}: no page errors ` + (errors[0] || ""));
    await page.context().close();
  }

  // ---- phone width
  ({ page, errors } = await open(browser, { viewport: { width: 390, height: 844 } }));
  await page.click('[data-tab="vow"]');
  await page.waitForFunction(() => MouthVoice.status === "ready", null, { timeout: 15000 });
  ok(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 0, "phone width: no sideways scrolling");
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/hub-phone.png" });
  await page.context().close();

  await browser.close();
  console.log(fails.length ? `\n${fails.length} FAILED: ${fails.join(" | ")}` : "\nALL HUB CHECKS PASS");
})();
