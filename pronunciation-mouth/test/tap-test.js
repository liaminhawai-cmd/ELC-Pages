/* Tapping a sound plays the computer voice; the teacher's recording waits, labelled, in the
   sound's panel and plays only when asked. The real recordings live on the Phonics site, which
   tests can't reach, so this serves a stand-in manifest and a short tone for three sounds.
   Serve the repo root on 127.0.0.1:8863, then: node pronunciation-mouth/test/tap-test.js */
const { chromium } = require("playwright");
const PROBE = require("./probe.js");
const URL = "http://127.0.0.1:8863/pronunciation.html";
let failed = 0;
const ok = (c, msg, extra) => { console.log(`${c ? "PASS" : "FAIL"} ${msg}${extra !== undefined ? " " + extra : ""}`); if (!c) failed++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* a 0.6 s, 330 Hz tone as a WAV: the stand-in "teacher recording" */
function toneWav() {
  const sr = 22050, n = Math.round(sr * 0.6), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVE", 8); b.write("fmt ", 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 330 * i / sr) * 8000), 44 + i * 2);
  return b;
}
const MANIFEST = { "iː (see)": { files: ["see.wav"], words: [] }, "eɪ (day)": { files: ["day.wav"], words: [] }, "s (sun)": { files: ["sun.wav"], words: [] } };
const WAV = toneWav();

async function open(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(PROBE);
  await page.addInitScript(() => {
    window.__plays = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { window.__plays.push(decodeURIComponent(this.currentSrc || this.src)); return play.call(this); };
  });
  await page.route(/github\.io/, (r) => {
    const u = r.request().url();
    if (/\/Phonics\/sounds\/manifest\.json/.test(u)) return r.fulfill({ contentType: "application/json", body: JSON.stringify(MANIFEST) });
    if (/\/Phonics\/sounds\/.+\.wav/.test(u)) return r.fulfill({ contentType: "audio/wav", body: WAV });
    return r.abort();
  });
  await page.goto(URL);
  await page.waitForFunction(() => !!window.Anatomy && document.querySelector("#vowelChart .ph"), null, { timeout: 30000 });
  return { ctx, page, errors };
}
const peakOver = async (page, ms) => { let p = 0; for (let t = 0; t < ms; t += 80) { p = Math.max(p, (await page.evaluate(() => window.__level())).peak); await wait(80); } return p; };
const plays = (page) => page.evaluate(() => window.__plays.slice());
async function tapChip(page, sel) {
  await page.$eval(sel, (el) => el.scrollIntoView({ block: "center" }));
  await wait(150);
  const b = await (await page.$(sel)).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await wait(60); await page.mouse.up();
}

(async () => {
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const { ctx, page, errors } = await open(browser);
  await page.click('[data-tab="vow"]');
  await page.waitForFunction(() => window.MouthVoice && MouthVoice.status === "ready" && window.MouthView && MouthView.status === "ready", null, { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('#vowelChart .ph[data-s="/iː/"]'));

  // vowel on the chart
  await tapChip(page, '#vowelChart .ph[data-s="/iː/"]');
  const vPeak = await peakOver(page, 500);
  ok(vPeak > 0.01, "tapping /iː/ plays the computer voice", vPeak.toFixed(3));
  ok((await plays(page)).length === 0, "…and not the teacher's recording", JSON.stringify(await plays(page)));
  const box = await page.evaluate(() => { const b = document.querySelector("#detail .recbox"); const a = b && b.querySelector("audio"); return b ? { label: b.querySelector(".reclabel").textContent, src: decodeURIComponent(a.getAttribute("src")) } : null; });
  ok(box && /teacher's recording/.test(box.label) && /see\.wav$/.test(box.src), "its panel has the teacher's recording, labelled", JSON.stringify(box));
  await page.evaluate(() => document.querySelector("#detail .recbox audio").play());
  await wait(300);
  ok((await plays(page)).some((u) => /see\.wav$/.test(u)), "the recording plays when asked");
  await wait(700);

  // diphthong chip under the chart
  await page.click('[data-tab="dip"]');
  const before = (await plays(page)).length;
  await page.click('#dipChips [data-dp="0"]');
  const dPeak = await peakOver(page, 600);
  ok(dPeak > 0.01, "tapping /eɪ/ plays the computer voice gliding", dPeak.toFixed(3));
  ok((await plays(page)).length === before, "…and not the teacher's recording");
  ok(await page.evaluate(() => !!document.querySelector('#detail .recbox audio[src*="day.wav"]')), "its panel has the teacher's recording");
  await wait(600);

  // consonant: the mouth model says it
  await page.click('[data-tab="cons"]');
  const b2 = (await plays(page)).length;
  await page.click('#tab-cons .ph[data-s="/s/"]');
  const cPeak = await peakOver(page, 1400);
  ok(cPeak > 0.01, "tapping /s/ plays the mouth model saying it", cPeak.toFixed(3));
  ok((await plays(page)).length === b2, "…and not the teacher's recording");
  ok(await page.evaluate(() => !!document.querySelector('#detail .recbox audio[src*="sun.wav"]')), "its panel has the teacher's recording");
  await wait(1500);

  // just the consonant, like the teacher's recording: /g/ is a short "G", not "ah-G-ah"
  await page.click('#tab-cons .ph[data-s="/g/"]');
  let on = 0, heard = false; const trace = [];
  for (let t = 0; t < 1600; t += 30) { const pk = (await page.evaluate(() => window.__level())).peak; trace.push(pk.toFixed(3)); if (pk > 0.004) { on += 30; heard = true; } await wait(30); }
  ok(heard && on < 560, "/g/ is said on its own, about as long as the teacher's (~0.25 s)", on + " ms sounding" + (on >= 560 ? " · " + trace.join(" ") : ""));
  await wait(600);

  // her recording plays → the mouth moves in time with it
  const playRec = () => page.evaluate(() => document.querySelector("#detail .recbox audio").play().then(() => true, (e) => String(e)));
  await page.click('[data-tab="vow"]');
  await tapChip(page, '#vowelChart .ph[data-s="/iː/"]');
  await wait(1600);
  ok(/moves with it/.test(await page.textContent("#detail .recbox .reclabel")), "the recording's label says the mouth moves with it");
  ok((await playRec()) === true, "the recording plays");
  await wait(250);
  const vs = await page.evaluate(() => ({ cap: document.querySelector("#vowCut .mv-cap").textContent, dot: getComputedStyle(document.querySelector("#vowelChart .glidedot")).display }));
  ok(/high, front/.test(vs.cap) && vs.dot === "block", "while /iː/ is heard: the mouth and the dot are at /iː/", JSON.stringify(vs));
  await wait(1200);
  const ve = await page.evaluate(() => ({ cap: document.querySelector("#vowCut .mv-cap").textContent, dot: getComputedStyle(document.querySelector("#vowelChart .glidedot")).display }));
  ok(ve.cap === "Resting" && ve.dot === "none", "after it: back to rest", JSON.stringify(ve));

  await page.click('[data-tab="dip"]');
  await page.click('#dipChips [data-dp="0"]');
  await wait(1800);
  await playRec();
  await wait(120);
  const p1 = await page.evaluate(() => { const d = document.querySelector("#dipChart .glidedot"); return { show: getComputedStyle(d).display, left: d.style.left, top: d.style.top }; });
  await wait(330);
  const p2 = await page.evaluate(() => { const d = document.querySelector("#dipChart .glidedot"); return { left: d.style.left, top: d.style.top }; });
  ok(p1.show === "block" && (p1.left !== p2.left || p1.top !== p2.top), "while /eɪ/ is heard: the dot glides across the chart", JSON.stringify([p1, p2]));
  await wait(900);

  await page.click('[data-tab="cons"]');
  await page.click('#tab-cons .ph[data-s="/s/"]');
  await wait(2200);
  const tf0 = await page.evaluate(() => consCtl.teleFrames);
  await playRec();
  let syncPeak = 0, capSeen = "";
  for (let k = 0; k < 10; k++) { syncPeak = Math.max(syncPeak, (await page.evaluate(() => window.__level())).peak); const c = await page.textContent("#consCut .mv-cap"); if (/in time/.test(c)) capSeen = c; await wait(90); }
  const tf1 = await page.evaluate(() => consCtl.teleFrames);
  ok(tf1 > tf0 + 8 && /in time/.test(capSeen), "while /s/ is heard: the model's mouth moves with it", `${tf0} → ${tf1} frames, "${capSeen}"`);
  ok(syncPeak < 0.003, "…silently (only her recording is heard)", syncPeak.toFixed(4));
  await wait(1200);

  // Simple voice: vowels use the simple synth; consonants have no synth, so the recording plays
  await page.click('[data-tab="vow"]');
  await page.click('#tab-vow [data-voice="simple"]');
  await page.click('[data-tab="cons"]');
  const b3 = (await plays(page)).length;
  await page.click('#tab-cons .ph[data-s="/s/"]');
  await wait(400);
  ok((await plays(page)).slice(b3).some((u) => /sun\.wav$/.test(u)), "Simple: a consonant tap plays the teacher's recording (no synth for consonants)");
  await page.click('[data-tab="vow"]');
  await wait(300);
  const b4 = (await plays(page)).length;
  await tapChip(page, '#vowelChart .ph[data-s="/iː/"]');
  const sPeak = await peakOver(page, 500);
  ok(sPeak > 0.01 && (await plays(page)).length === b4, "Simple: a vowel tap plays the simple synth, not the recording", sPeak.toFixed(3));

  ok(errors.length === 0, "no page errors", errors.join(" | "));
  await ctx.close();
  await browser.close();
  console.log(failed ? `\n${failed} TAP CHECK(S) FAILED` : "\nALL TAP CHECKS PASS");
  process.exit(failed ? 1 : 0);
})();
