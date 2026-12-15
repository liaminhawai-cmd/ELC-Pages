/* Stands in for CHIMERA's src/wasm/chimera.ts inside cutaway.js. The real module fetches and
   compiles its own copy of the engine; the hub already has one (voice.js compiles chimera.wasm
   for the voice), so view.js instantiates that compiled module on the page and leaves its
   exports on globalThis.__elcChimeraExports. call() is CHIMERA's own, unchanged. */
type Fn = (...a: number[]) => number;
interface ChimeraExports {
  memory: WebAssembly.Memory;
  chimera_alloc: Fn;
  chimera_free: Fn;
  chimera_call: Fn;
  chimera_result_ptr: Fn;
  chimera_result_len: Fn;
}

function x(): ChimeraExports {
  const e = (globalThis as any).__elcChimeraExports as ChimeraExports | undefined;
  if (!e) throw new Error("engine not loaded (view.js sets __elcChimeraExports first)");
  return e;
}

export function chimeraReady(): boolean {
  return !!(globalThis as any).__elcChimeraExports;
}

export function initChimera(): Promise<void> {
  return Promise.reject(new Error("not used in the hub: view.js instantiates the engine"));
}

export function chimeraModule(): WebAssembly.Module {
  throw new Error("not used in the hub");
}

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Call the engine's JSON interface (crates/chimera-wasm/src/api.rs); throws on an engine error. */
export function call<T>(fn: string, args: Record<string, unknown> = {}): T {
  const e = x();
  const bytes = enc.encode(JSON.stringify({ fn, ...args }));
  const p = e.chimera_alloc(bytes.length);
  new Uint8Array(e.memory.buffer, p, bytes.length).set(bytes);
  const status = e.chimera_call(p, bytes.length);
  e.chimera_free(p, bytes.length);
  const out = dec.decode(new Uint8Array(e.memory.buffer, e.chimera_result_ptr(), e.chimera_result_len()));
  const v = JSON.parse(out);
  if (status !== 0) throw new Error(`engine ${fn}: ${v.error}`);
  return v as T;
}
