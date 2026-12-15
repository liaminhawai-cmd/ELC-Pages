# The Pronunciation Hub's mouth-model voice

When a student presses and drags on the hub's vowel or diphthong chart, this is the
voice they hear (unless they switch to **Simple**, or their device can't run it).
Tapping a sound still plays the teacher's recording from the Phonics sound bank.

The voice is **CHIMERA**, a physical-modelling voice synthesizer by Jameson Hodge
(<https://github.com/jamesondh/chimera-vocal-synth>, MIT licence, `LICENSE-CHIMERA.txt`).
It simulates air moving through a model of a human airway: lungs, vocal folds,
throat, tongue, jaw and lips. The hub tells it where the tongue, jaw and lips are,
and the physics makes the sound. Nothing is sampled or recorded.

## Files

| file | what it is |
|---|---|
| `chimera.wasm` | the CHIMERA engine, built unchanged from the commit below |
| `worklet.js` | runs the engine on the browser's audio thread (an AudioWorklet) |
| `voice.js` | the page side: downloads the engine, turns a point on the vowel chart into a mouth shape, falls back to the simple synth |
| `build/make-voice.mjs` | rewrites the vowel table in `voice.js` from `chimera.wasm` |
| `cutaway.js` | CHIMERA's own side-view drawing of the head (its `src/ui/render`, unchanged), for the mouth view; built by `build/make-cutaway.mjs` |
| `view.js` | the mouth view: draws `cutaway.js` above the vowel charts from the same mouth shapes the voice is given |
| `HANDOVER.md` | the mouth view's plan, decisions and status: read it before changing anything here |
| `test/` | browser tests (Playwright): `hub-test.js`, `smoke.js`, `cutaway-test.js`, `bundle-check.js`, and `probe.js` (the audio tap they share) |
| `LICENSE-CHIMERA.txt`, `THIRD-PARTY-NOTICES.txt` | the licences of everything inside `chimera.wasm` and `cutaway.js` |

## From a point on the chart to a mouth shape

CHIMERA's own calibration fits each of its vowels to measured formants: the English
vowels to Hillenbrand, Getty, Clark & Wheeler (1995), American English men. `voice.js`
holds those fitted mouth shapes at their places on the vowel chart. Between them the
shape is a blend of the nearest ones (inverse-distance weighting), and the formants
follow from the physics. Two additions: a close central rounded /ʉ/ (the Aussie and
Kiwi "food" vowel) made from /ɨ/'s tongue and /u/'s lips, and the r-coloured /ɝ/,
which only joins in on the US chart so the other accents' "her" vowel isn't rhotic.

Checked against the engine before shipping (December 2026):

- At each fitted vowel's own place the model's F1 and F2 are within 5 % of the
  measured values.
- At the hub's US chart positions the model is on average about 8 % from
  Hillenbrand's F1/F2. The simple synth it replaces was about 17 % away.
- The browser path (`worklet.js` in Chromium) gives the same samples as the engine
  run directly: the largest difference was exactly 0.
- What this can't show: how it sounds to a listener. The Aussie, Kiwi and UK chart
  positions are the hub's classroom-model positions, not measured data; the
  mouth model follows them.

## Speed

The engine simulates the airway at 60 kHz or more, so it costs about the same on any
device: on a 2.1 GHz server core it ran 1.3–2× faster than real time. If a device
can't keep up (the audio thread reports over 90 % of its budget three times in a
row), `voice.js` turns the mouth model off for that visit and the simple synth plays.
While nothing is playing, the audio thread stops simulating.

## Rebuilding after a CHIMERA update

Built from commit `ea1e935` (engine 0.2.2) with the repository's own command:

```sh
rustup target add wasm32-unknown-unknown
cargo build -p chimera-wasm --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/chimera_wasm.wasm <ELC-Pages>/pronunciation-mouth/chimera.wasm
node <ELC-Pages>/pronunciation-mouth/build/make-voice.mjs
```

Then bump `build` in `pronunciation.html` and `pronunciation-enhancer.js`, and the
`?v=` on the `voice.js` script tag in `pronunciation-core.html`, so browsers fetch the
new files. If the engine's gesture layout or C interface changes, `worklet.js` may
need the same change (see the engine's `crates/chimera-wasm/src/lib.rs`).
