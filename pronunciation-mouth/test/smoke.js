const { chromium } = require("playwright");
const BASE = "http://127.0.0.1:8863/";
const fails = [];
const ok = (c, l) => { console.log((c ? "PASS " : "FAIL ") + l); if (!c) fails.push(l); };
(async () => {
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + "pronunciation.html");
  await page.waitForSelector("#consTable td", { state: "attached" });
  ok((await page.$$("#consTable .ph")).length === 23, "23 consonant chips, one per consonant in the data");
  await page.click('#consTable .ph[data-s="/θ/"]');
  await page.waitForSelector("#detail .big");
  ok((await page.textContent("#detail .big")) === "/θ/", "consonant detail opens");
  await page.click('[data-tab="vow"]');
  ok((await page.$$("#vowelChart .ph")).length === 12, "12 vowel chips");
  await page.click('#vowelChart .ph[data-s="/æ/"]');
  ok((await page.textContent("#detail .big")) === "/æ/", "vowel detail opens");
  await page.click('#tab-vow [data-accent="rp"]');
  ok((await page.textContent("#detail .big")) === "/æ/", "accent switch keeps the detail open");
  ok(await page.$eval('#tab-vow [data-accent="rp"]', (b) => b.classList.contains("on")), "RP accent selected");
  await page.click('#tab-vow [data-accent="aus"]');
  await page.click('[data-tab="dip"]');
  ok((await page.$$("#dipChips .ph")).length === 5, "5 diphthong chips");
  await page.click('#dipChips .ph[data-s="/aɪ/"]');
  await page.waitForTimeout(900);
  ok((await page.textContent("#detail .big")) === "/aɪ/", "diphthong detail opens (and its glide runs)");
  const play = await page.$("#detail [data-play-dip]");
  if (play) { await play.click(); await page.waitForTimeout(900); }
  console.log("     Hear it on a diphthong: " + (play ? "clicked (no recording reachable here, so the voice played)" : "not shown (a recording exists)"));
  for (const t of ["pat", "stress"]) {
    await page.click(`[data-tab="${t}"]`);
    ok(await page.$eval(`#tab-${t}`, (p) => p.classList.contains("on") && p.textContent.length > 200), `${t} tab renders`);
  }
  await page.goto(BASE + "pronunciation.html?sound=a%C9%AA");
  await page.waitForSelector("#detail .big", { state: "attached" });
  await page.waitForTimeout(500);
  ok((await page.textContent("#detail .big")) === "/aɪ/" && await page.$eval("#tab-dip", (p) => p.classList.contains("on")), "deep link ?sound=aɪ opens the diphthong");
  await page.goto(BASE + "pronunciation.html?assign");
  await page.waitForSelector("#consTable td", { state: "attached" });
  ok(await page.evaluate(() => !!document.getElementById("focusArea")), "teacher assign mode loads");
  ok(errors.length === 0, "no page errors in the smoke test " + (errors[0] || ""));
  await browser.close();
  console.log(fails.length ? "\nFAILED: " + fails.join(" | ") : "\nSMOKE TEST PASSES");
})();
