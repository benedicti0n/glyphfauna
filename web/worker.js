// Render worker: renders individual frames in parallel with other workers.
// Gets the source frames once (shared memory when available), then renders whatever frame index it's asked for.
import { Sequence, Renderer } from "./engine.js";

let renderer = null;

async function loadFonts() {
  if (!self.fonts || typeof FontFace === "undefined") return;
  for (const [weight, file] of [["300", "JetBrainsMono-Light"], ["400", "JetBrainsMono-Regular"]]) {
    const f = new FontFace("JBM", `url(${new URL(`fonts/${file}.woff2`, import.meta.url)})`, { weight });
    await f.load();
    self.fonts.add(f);
  }
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "init") {
      await loadFonts();
      const { n, w, h, cw, ch, lumBuf, rgbBuf } = m;
      const frames = [];
      for (let k = 0; k < n; k++) {
        frames.push({
          lum: new Uint8Array(lumBuf, k * w * h, w * h), w, h, cw, ch,
          rgb: rgbBuf ? new Uint8ClampedArray(rgbBuf, k * cw * ch * 4, cw * ch * 4) : null,
        });
      }
      const seq = new Sequence(frames, m.frameMs, m.opts);
      renderer = new Renderer(seq, m.theme, m.seed, m.opts);
      self.postMessage({ type: "ready" });
    } else if (m.type === "frame") {
      const img = renderer.frame(m.i);
      self.postMessage({ type: "frame", i: m.i, buf: img.data.buffer, w: img.width, h: img.height }, [img.data.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: "error", message: err && err.message ? err.message : String(err) });
  }
};
