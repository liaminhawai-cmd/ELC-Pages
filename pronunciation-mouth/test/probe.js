/* Before any page script: tee everything that reaches the speakers into an analyser, count
   AudioWorkletNodes and messages to them. Test-only; nothing like this is in the page. */
module.exports = () => {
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
    window.AudioWorkletNode = class extends AWN { constructor(...a) { super(...a); window.__wn.push(this); const post = this.port.postMessage.bind(this.port); this.__posts = 0; this.port.postMessage = (m, ...t) => { this.__posts++; return post(m, ...t); }; } };
  }
};
