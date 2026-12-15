# Handover: the mouth view (CHIMERA cutaway) in the Pronunciation Hub

For whoever continues this work (person or AI). Read this first, then `README.md` in
this folder. Keep this file current: update the status list in the same commit as the
work.

## What the teacher asked for

"Full integration" of CHIMERA's live side-view cutaway of the head into the hub
(Dec 2026), saved incrementally so the work can be handed over at any point. The
press-and-drag **voice** is already CHIMERA (commit 85afc25); this is the **picture**.

## Decisions already taken

- **The view follows the voice switch.** "Mouth model" voice → CHIMERA's cutaway;
  "Simple" voice, or the engine is off on this device → the hand-drawn diagram from
  `pronunciation-enhancer.part*.txt` exactly as before. No second switch, and the
  picture always comes from the model that makes the sound.
- **CHIMERA's dark, glowing look is kept** (the teacher liked it). Not re-themed.
- **Layout in mouth-model mode:** the cutaway gets its own black panel. Since 15 Dec 2026
  (the teacher said the alignment was off) it sits **beside the chart** whenever the tab is
  ≥ 700 px wide (`@container`), stretched to the chart card's top and height, 200–280 px
  wide: the stacked, sticky panel slid over the top row of chips when scrolled, and its
  620 px width matched neither the card nor the model's tall crop. Below 700 px (phones) it
  is still **above the chart and sticky**, height `clamp(180px, 28vh, 260px)`, now the
  card's full width. The chart uses nearly its full width (`CHART_OFF 4`,
  `CHART_SCALE .92`, no head inside it).
- **The Phonics trainer is not touched.** `Phonics/anatomy.js` and the enhancer are the
  SAME hand-drawn artwork; that stays true, because the enhancer is still the fallback.
- **No 3D head** (three.js, GPU-heavy for school devices).
- **Tapping a sound plays the computer voice** (the teacher asked, Dec 2026); the
  teacher's recording sits in the sound's panel ("🎙 Your teacher's recording", the right
  column on wide screens) and plays only when asked. Vowel chips on a chart sound on press;
  diphthong chips play the glide on tap; consonants are said by the mouth model ("ɑCɑ"). In
  Simple mode, or with the model off, a consonant tap plays the teacher's recording, because
  the simple synth makes vowels only.

## Status

- [x] **Step 1 — tools, bundle, tests, this file.** Nothing on the site loads them yet.
- [x] **Step 2 — vowels and diphthongs.** `view.js` (window.MouthView): crop to the whole
      tube (vocal folds to lips), five labels kept inside the panel, a caption in words
      (also the panel's aria-label), adaptive glow, reduced motion (snaps), loads only when
      a panel is on screen; hub layout above; tied to the voice switch; hand-drawn fallback
      on Simple / failed download / too slow. Also fixed an old bug: after a drag that ended
      off its chip, the next tap on any sound was swallowed (`suppressClick`).
      `test/cutaway-test.js` passes (desktop, wide, phone, failed download, reduced motion),
      and so do `hub-test.js` and `smoke.js`.
- [x] **Step 3 — live airflow and pressure.** `worklet.js` takes `{telemetry: true|false}`
      (a toggle alone doesn't wake it) and, while it sounds, posts `{type:"tele", t, nPh, nOr,
      sr}` every 6 blocks (~60 Hz), decoded like CHIMERA's `src/worklet/telemetry.ts` (active
      gesture labels skipped), arrays transferred. `voice.js`: `MouthVoice.onTelemetry(fn)`
      → unsubscribe; the first listener switches the worklet's telemetry on, the last off.
      `view.js`: a panel subscribes only while on screen (IntersectionObserver); with fresh
      telemetry (< 160 ms) it draws the engine's own articulation (`VoiceModel.articFromArray`)
      with `{pressure, particles}` on — amber pressure across the airway, air streaks, noise
      dots — and rebuilds its `VoiceModel` at the device's sample rate if the section counts
      differ. Slow device: glow goes first, then physics. Tests: `cutaway-test.js` checks the
      telemetry frames and that they stop after the sound dies away; `hub-test.js`'s
      `chartPoint` now scrolls the chart's section under the top bar before pressing.
- [x] **Step 4 — consonants.** In mouth-view mode a consonant's detail shows a panel
      zoomed to the place of articulation (`MouthView.cropFor(place)`), and the model says
      "ɑCɑ" twice, **muted** (the teacher's recording is the sound to copy); "Hear the model"
      says it once out loud. Planning runs on the page (`MouthView.plan(ipa)`: CHIMERA's
      `tokenizeIpa` + `planPhrases`, rate 0.6, gestures encoded into the engine's 272-byte
      records there, because the audio thread may lack TextEncoder);
      `MouthVoice.say(ctx, plan, {muted})` sends `{plan, n, lead, mute}` to the worklet,
      which copies the records into `engine_records` and calls `engine_schedule`; muted means
      the worklet zeroes its output but still simulates and posts telemetry, so the panel
      draws the real movement, air and hiss. A chart voice (`source`/`gate`) stops planned
      speech (`engine_stop_speech`) and unmutes. Simple / engine off → the hand-drawn
      close-up, as before. Tests: `cutaway-test.js` (/s/ silent with telemetry, Hear is
      audible, /p/ /k/ /h/ /r/ /tʃ/ play, a vowel still sounds afterwards, Simple falls back);
      the audio tap both browser tests use is `test/probe.js`.

**All four steps are done** (Dec 2026). Not yet checked: by ear, and on real school devices
(iPad Safari draws without the glow, since it has no canvas filter; a slow Chromebook
should drop the glow, then the air, then fall back to the hand-drawn head if the voice
itself is too slow).

## Matching the teacher's recordings (Dec 2026, asked for)

The teacher asked: consonants on their own (no "ɑCɑ"), a little schwa only where needed, and
"listen to my audio and match it". Her recordings (Phonics `recordings/au/phonemes/<id>.mp3`)
were measured, not listened to (`build/teacher-match/`):

- `analyse-recs.js` — length, a run summary (silence / hiss / voiced / vowel-like) and pitch.
  Her pitch is ~145 Hz (vowels ~115–150), so the model keeps its adult body; `voice.js` vowels
  now fall 145 → 125 Hz and planned speech uses f0 145.
- `calib.js` (with `lab.js`, the engine in Node) — her style: voiceless stops clipped with no
  vowel (/p t k tʃ h/), voiced stops with a little schwa (/bə də gə dʒə/; a lone /b/ comes out
  as /p/), everything else held (/sː mː lː/…), and the planner rate searched until the model
  is as long as her recording (capped at 1.1 s; /s/ matched to its 540 ms hiss, the rest of
  that file is breath). The result is `CONS_SAY` in `pronunciation-core.html`.
- Her voiceless stops have almost no energy below 350 Hz; the model's had a low thump, so
  `voice.js` puts a 300 Hz high-pass in the audio path while saying /p t k tʃ/ (`hp` in
  `CONS_SAY`), off otherwise.
- Vowel taps last like hers: short vowels 350 ms, long (ː) 650 ms (`vowelMs`).
- Fixed on the way: planned speech now closes the chart voice's gate first, or a vowel cut off
  by a consonant tap kept sounding forever.
- **Diphthong paths from her recordings — done** (`formants.js`: LPC formant tracks; her 12
  single vowels fitted onto the chart, then warped so each lands exactly on its chart spot;
  her diphthongs pushed through that). Start = median of the first quarter; end = furthest
  point of the glide (highest F2 for day/my/boy, lowest F2 for now, lowest F1 for go). In
  `ACCENTS.aus.dips` (Aussie only; other accents untouched), with `chipAt` where chips
  collided; her hold–glide–hold timing, doubled for watching, is `t` on each diphthong.
  Her "my" fronts far more than it rises (F1 stays ~870–940 Hz), so it is drawn low; that is
  her recording, not a tracking miss.
- **Curved paths — done** (she said the straight lines weren't hers). `formants.js` now gives
  each diphthong 10 points at equal time steps from her onset to where her glide ends (so the
  spacing carries her speed), lightly smoothed; `ACCENTS.aus.dips[...].path` + `t:[0, ms×2,
  hold×2]`. `accDip` passes `path`; `dipPath(d)` (straight line when there is none),
  `pathAt(P,u)` (time-linear on her points, eased on a straight line) and `dipSVGPath(P)`
  (Catmull–Rom curve) drive the chart's trail, `flyDot` (dot and mouth) and `playDip` (the
  voice is set frame by frame along the curve).
- **The mouth faces left** (she asked, so the chart lines up with the mouth): `view.js` draws
  CHIMERA mirrored (`setTransform(-dpr, 0, 0, dpr, width, 0)`); labels are drawn unmirrored at
  mirrored places. The hand-drawn head already faced left.
- **A very faint still head behind each vowel chart** (she asked): `MouthView.shadow(chart,
  {frontPct: cpx(0)})`, rest pose, mirrored, scaled so behind-the-teeth (5.2 cm) sits at the
  chart's front edge, the palate (9.6) at the top and a low tongue (5.0) at the bottom;
  CSS `.mv-shadow` opacity .1, greyed, edges faded by a radial mask (15 Dec 2026: the cut-off
  lips and jaw at the chart's left edge looked wrong). It never triggers the engine download: it draws when
  something else has loaded it.
- **Her recording with the mouth moving in time — done.** `hookRecSync(sym)` (end of
  `showDetail`) measures the panel's recording in the browser (`recTimes(url)`: fetch,
  `decodeAudioData`, onset/offset = 10 ms slices within 35 dB of its loudest; cached, so a
  re-recorded file lines up too) and, on `playing` from the start, `syncRec`: a vowel sets the
  chart's face (mouth view or hand-drawn) and dot from her onset to her offset; a diphthong runs
  `flyDot(d, timing)` with her hold–glide–hold proportions scaled to her sound; a consonant runs
  the model's silent plan at its `CONS_SAY` rate, started `0.05 s + plan.start` before her onset
  (`MouthView.plan` now returns `start`). Pausing stops it (`stopSync`). The label reads "Your
  teacher's recording · the mouth moves with it". `tap-test.js` checks all three (Chromium is
  launched with autoplay allowed).

## Ideas not done (ask the teacher first)

- The Phonics trainer still draws the hand-drawn diagram (`Phonics/anatomy.js`); bringing
  the mouth view there would mean loading the engine on those pages too.
- A vowel's detail card could show a still of the model's mouth for that vowel.
- Captions for consonants could use the hub's own place/manner words (`PLACE_HOW`,
  `MANNER_HOW`) instead of a fixed line.

## Files

| File | What it is |
|---|---|
| `cutaway.js` | CHIMERA's renderer (`src/ui/render`, unchanged) as one classic script setting `window.ChimeraCutaway` = { AnatomyRenderer, Glow, VoiceModel, NEUTRAL, ARTIC_KEYS }. Generated. |
| `build/make-cutaway.mjs` | Builds `cutaway.js` with Bun from a CHIMERA checkout (pinned to ea1e935). |
| `build/cutaway/entry.ts` | What the bundle exposes. |
| `build/cutaway/chimera-shim.ts` | Replaces CHIMERA's wasm loader so the bundle uses the engine the page already compiled. |
| `view.js` | `window.MouthView`: loads the engine on the page + `cutaway.js`, `attach(panel)` → controller with the hub's face interface (`set(x,y)`, `idle()`, `pose(artic, words)`). |
| `test/cutaway-test.js` | The mouth view in the hub (layout, drawing, captions, fallbacks). |
| `test/bundle-check.js` | Loads the engine + `cutaway.js` in Chromium and draws one pose. |
| `test/tap-test.js` | Taps play the computer voice, not the recording; the recording is in the panel and plays when asked (serves a stand-in manifest and tone, since the real recordings are on the Phonics site). |
| `build/teacher-match/` | Scripts that measured the teacher's recordings and matched the model to them (see "Matching the teacher's recordings"). |
| `test/probe.js` | Test-only audio tap (what reaches the speakers), shared by the browser tests. |
| `test/hub-test.js` | The voice tests (31 checks). |
| `test/smoke.js` | Every tab of the hub still works. |

## How it fits together

1. `voice.js` compiles `chimera.wasm` once (`MouthVoice.preload()`), for the worklet.
2. The view instantiates that same compiled module on the page
   (`WebAssembly.instantiate(module, {})`), sets `globalThis.__elcChimeraExports`, then
   adds a `<script src="cutaway.js">`. **Order matters:** CHIMERA's `engine.ts` calls the
   engine's `catalog` while it is being evaluated.
3. Per frame: `articulation = MouthVoice.articAt(x, y)` (the same mapping the voice
   uses) → `model.frame(articulation)` (0.55 ms) → `renderer.draw(...)` → `glow.apply(...)`.
4. CHIMERA frames the whole head; at hub sizes the mouth is tiny. After `renderer.resize(w,h)`
   override `renderer.scale/ox/oy` to fit a crop box in body cm (spike used
   x −2.2…8.6, y 1.2…12.2; include down to y ≈ −1 to show the vocal folds for vowels).
5. The glow pass is nearly all the cost (14–50 ms/frame with it vs 2–6 ms without on a 4×
   slowed CPU, headless): measure frame time and switch the glow off when it is slow.

Renderer call, as CHIMERA's `AnatomyView.tsx` does it:
`r.draw(ctx, model, frame, artic, tele|null, {pressure, particles, grid, calipers}, {hover:null, drag:null, showHandles:false, dt, formants:[], slots:[], info:[]})`,
after filling the canvas black and `ctx.setTransform(dpr,0,0,dpr,0,0)`; then
`glow.apply(canvas, ctx, dpr)`.

## Build and test

```sh
# rebuild the bundle (needs bun; no npm install)
git clone https://github.com/jamesondh/chimera-vocal-synth /somewhere/chimera
git -C /somewhere/chimera checkout ea1e935
CHIMERA=/somewhere/chimera bun pronunciation-mouth/build/make-cutaway.mjs

# browser tests: serve the repo root on 127.0.0.1:8863, then
python3 -m http.server 8863 --bind 127.0.0.1 &
node pronunciation-mouth/test/bundle-check.js
node pronunciation-mouth/test/hub-test.js     # prints ALL HUB CHECKS PASS
node pronunciation-mouth/test/smoke.js        # prints SMOKE TEST PASSES
node pronunciation-mouth/test/cutaway-test.js # prints ALL CUTAWAY CHECKS PASS (SHOTS=dir for screenshots)
node pronunciation-mouth/test/tap-test.js     # prints ALL TAP CHECKS PASS
```
Playwright must be installed (`require("playwright")`); requests to `*.github.io` are
blocked or aborted in the tests on purpose (offline).

## Hub wiring (pronunciation-core.html)

- `mouthViewOn()` decides the mode: voice switch on Mouth model, `MouthView` and
  `MouthVoice` both supported and not "off".
- `drawVowels()`/`drawDips()` pick the layout each time: `setChartGeometry(mode)`,
  `modelChartSVG()` (trapezium only) or the enhancer's `chartSVG()`, show/hide
  `#vowCut`/`#dipCut`, and set `faceCtls.vowelChart`/`dipChart` to the panel's controller
  (`cutCtl(panelId)`, one per panel, reused) or to `makeFaceCtl(el)`.
- `refreshChartMode()` redraws when the mode flips (status changes, voice switch), but
  waits for the end of a drag (`redrawWaiting`).

## Things that will bite

- **Sample rate is the engine's cost.** The hub's AudioContext runs at 24 kHz (`audioCtx()` in
  `pronunciation-core.html`). At the device's 48 kHz the engine needed 0.7 to 1.2 s of CPU per
  second of sound on the teacher's laptop; the worklet reported load over 0.9 three times, the
  voice switched itself off as "too slow", and the picture fell back to the hand-drawn face
  ("it keeps toggling back", 15 Dec 2026). At 24 kHz the load is 0.2 to 0.5. Don't create a
  second context at the device rate for the voice.

- **The enhancer overrides core functions** at load: `window.chartSVG`, `makeFaceCtl`,
  `mouthDiagram`, and wraps `showDetail`, then calls `drawVowels()`/`drawDips()` again.
  Mode switches must go through the core's `drawVowels()`/`drawDips()` so both layers agree.
- **Chart geometry:** `CHART_OFF`/`CHART_SCALE` in `pronunciation-core.html` place the
  trapezium (44% / .54 leaves room for the hand-drawn head). Pointer → chart mapping,
  chips, glide dot and diphthong paths all use them; the enhancer's own `chartX` is
  hard-coded to the same numbers.
- **Playwright can't intercept AudioWorklet module requests:** `hub-test.js` patches
  `AudioWorklet.prototype.addModule` in an init script instead.
- **Cache-busting:** bump the `?v=` on the `voice.js` script tag (it passes its query on
  to `chimera.wasm` and `worklet.js`) and the `build` string in `pronunciation.html` and
  `pronunciation-enhancer.js` whenever these files change.
- **Pushing:** the ELC-Pages clone used so far was shallow; push with
  `git -c push.negotiate=true push`. Other sessions push to main too: fetch and merge
  before pushing; never force-push.
- **House rules** (AGENTS.md): no student or staff names anywhere; say in each commit
  message what privacy and licence checks were done; keep UI text honest that this is a
  model, not a person.
