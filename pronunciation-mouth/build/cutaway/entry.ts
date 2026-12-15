/* The hub's mouth-model cutaway: CHIMERA's own side-view renderer (src/ui/render), unchanged,
   bundled by ../make-cutaway.mjs into ../../cutaway.js.

   Loading order matters: CHIMERA's engine module reads the engine's catalogue as soon as it
   is evaluated, so the engine must already be running when cutaway.js executes. view.js
   instantiates the compiled chimera.wasm on the page, stores its exports on
   globalThis.__elcChimeraExports, and only then adds the cutaway.js script tag.
   ("chimera/..." imports are resolved to the CHIMERA checkout by the build script.) */
import { AnatomyRenderer } from "chimera/ui/render/anatomy.ts";
import { Glow } from "chimera/ui/render/vector.ts";
import { VoiceModel } from "chimera/ui/analysis.ts";
import { NEUTRAL, ARTIC_KEYS } from "chimera/wasm/engine.ts";

(globalThis as any).ChimeraCutaway = { AnatomyRenderer, Glow, VoiceModel, NEUTRAL, ARTIC_KEYS };
