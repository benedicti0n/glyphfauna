import { THEMES, Sequence, Renderer, makeCanvas } from "./engine.js";
import { parseGIF, decompressFrames } from "./vendor/gifuct.esm.js";
import { GIFEncoder, quantize, applyPalette } from "./vendor/gifenc.esm.js";
import { Muxer, ArrayBufferTarget } from "./vendor/mp4-muxer.mjs";
import { captionFromCanvas } from "./caption.js";
import { GPURenderer, gpuSupported } from "./gpu.js";

// GPU (WebGL2) renderer when available; "?cpu" in the URL forces the CPU renderer
const USE_GPU = !/[?&]cpu\b/.test(location.search) && gpuSupported();

const $ = (id) => document.getElementById(id);
const MAX_SRC_W = 720;      // source frames are downscaled to this width for speed
const MAX_FRAMES = 120;

const state = { frames: null, frameMs: 100, name: "glyph", seq: null, renderer: null, busy: false, results: [] };

// ---------------------------------------------------------------- controls
const sliders = ["fill", "cx", "cy", "lo", "hi", "interp", "cell", "chars", "detail", "coreR", "coreG", "pos", "gifW"];
function baseCanvas() {
  const f = $("aspect").value;
  if (f === "16:9") return [1280, 720];
  if (f === "2:3") return [736, 1104];
  const ar = state.srcAR || 16 / 9;               // original: same ratio as the upload
  const w = Math.sqrt(1280 * 720 * ar);
  return [w, w / ar];
}
function readOpts(k = 1) {
  const v = (id) => parseFloat($(id).value);
  const base = baseCanvas();
  return {
    k, canvas: base.map((n) => Math.max(2, Math.round((n * k) / 2) * 2)),
    fitSource: $("aspect").value === "orig",
    fill: v("fill"), center: [v("cx"), v("cy")], threshold: [v("lo"), v("hi")],
    interp: v("interp"), cell: v("cell"), charSize: v("chars") <= 5 ? 0 : v("chars"), detail: v("detail"), detailRadius: Math.max(6, v("cell") * 0.6),
    detailContrast: 0.06, coreRadius: v("coreR"), coreGain: v("coreG"),
    black: $("bg").value === "black",
    original: currentTheme() === "original",
  };
}
function syncLabels() {
  for (const id of sliders) { const o = $(id + "_v"); if (o) o.textContent = $(id).value; }
  if (parseFloat($("chars").value) <= 5) $("chars_v").textContent = `auto (${Math.max(parseFloat($("cell").value), 12)})`;
}

// theme swatches
const themeRow = $("themes");
for (const [name, th] of Object.entries(THEMES)) {
  const b = document.createElement("button");
  b.className = "swatch"; b.dataset.theme = name; b.title = name;
  const glow = th.derived ? "#ffffff55" : th.swatch;
  b.innerHTML = `<i style="background:${th.swatch};box-shadow:0 0 14px ${glow}"></i><span>${name}</span>`;
  b.onclick = () => { document.querySelectorAll(".swatch").forEach((x) => x.classList.remove("on")); b.classList.add("on"); schedulePreview(true); };
  themeRow.appendChild(b);
}
const currentTheme = () => document.querySelector(".swatch.on")?.dataset.theme || "violet";
document.querySelector('.swatch[data-theme="violet"]').classList.add("on");

// ---------------------------------------------------------------- remember settings across reloads
const STORE = "glyphfauna.settings.v1";
const KEEP = [...sliders, "aspect", "bg", "seed", "res"];
const DEFAULTS = { theme: "violet", v: 2 };
for (const id of KEEP) DEFAULTS[id] = $(id).value;
function saveSettings() {
  try {
    const s = { v: 2, theme: currentTheme() };
    for (const id of KEEP) s[id] = $(id).value;
    localStorage.setItem(STORE, JSON.stringify(s));
  } catch {}
}
function applySettings(s) {
  for (const id of KEEP) if (s[id] !== undefined && s[id] !== null) $(id).value = s[id];
  if (s.theme && THEMES[s.theme]) document.querySelectorAll(".swatch").forEach((x) => x.classList.toggle("on", x.dataset.theme === s.theme));
}
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || "null");
  if (saved) { if ((saved.v || 1) < 2) saved.aspect = "orig"; applySettings(saved); }
} catch {}

// ---------------------------------------------------------------- loading
function lumFromRGBA(data, w, h) {
  // brightness as 8-bit (0-255): a quarter of the memory of floats, same precision as the source
  const L = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const r = data[p * 4], g = data[p * 4 + 1], b = data[p * 4 + 2];
    L[p] = Math.round(Math.max(r, g, b) * 0.6 + ((r + g + b) / 3) * 0.4);
  }
  return L;
}
function shrink(canvas, w, h) {
  const s = Math.min(1, MAX_SRC_W / w);
  const tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(h * s));
  const c = makeCanvas(tw, th), ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, tw, th);
  ctx.drawImage(canvas, 0, 0, tw, th);
  const lum = lumFromRGBA(ctx.getImageData(0, 0, tw, th).data, tw, th);
  // colour kept at half resolution (enough for tile colours, light on memory) for the "original" theme
  const cw = Math.max(1, Math.round(tw / 2)), ch = Math.max(1, Math.round(th / 2));
  const c2 = makeCanvas(cw, ch), x2 = c2.getContext("2d", { willReadFrequently: true });
  x2.imageSmoothingQuality = "high";
  x2.drawImage(c, 0, 0, cw, ch);
  return { lum, w: tw, h: th, rgb: x2.getImageData(0, 0, cw, ch).data, cw, ch };
}

async function loadGIF(file) {
  const gif = parseGIF(await file.arrayBuffer());
  const frames = decompressFrames(gif, true);
  const W = gif.lsd.width, H = gif.lsd.height;
  state.srcAR = W / H;
  const comp = makeCanvas(W, H), cctx = comp.getContext("2d", { willReadFrequently: true });
  const patch = makeCanvas(W, H), pctx = patch.getContext("2d");
  const out = [];
  let prev = null, delays = [];
  for (const f of frames.slice(0, MAX_FRAMES)) {
    if (prev && prev.disposalType === 2) cctx.clearRect(prev.dims.left, prev.dims.top, prev.dims.width, prev.dims.height);
    const saved = f.disposalType === 3 ? cctx.getImageData(0, 0, W, H) : null;
    const id = new ImageData(new Uint8ClampedArray(f.patch), f.dims.width, f.dims.height);
    pctx.clearRect(0, 0, W, H);
    pctx.putImageData(id, 0, 0);
    cctx.drawImage(patch, 0, 0, f.dims.width, f.dims.height, f.dims.left, f.dims.top, f.dims.width, f.dims.height);
    out.push(shrink(comp, W, H));
    if (saved) cctx.putImageData(saved, 0, 0);
    delays.push(f.delay || 100);
    prev = f;
  }
  const avg = delays.reduce((a, b) => a + b, 0) / delays.length;
  return { frames: out, frameMs: Math.max(20, avg) };
}

async function loadVideo(file) {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error("This browser can't read that video.")); });
  const fps = 20, n = Math.min(MAX_FRAMES, Math.max(1, Math.floor(v.duration * fps)));
  state.srcAR = v.videoWidth / v.videoHeight;
  const c = makeCanvas(v.videoWidth, v.videoHeight), ctx = c.getContext("2d");
  const out = [];
  for (let i = 0; i < n; i++) {
    v.currentTime = Math.min(v.duration - 0.001, i / fps);
    await new Promise((res) => (v.onseeked = res));
    ctx.drawImage(v, 0, 0);
    out.push(shrink(c, v.videoWidth, v.videoHeight));
    status(`Reading video… ${i + 1}/${n}`);
  }
  URL.revokeObjectURL(url);
  // soundtrack: decode the same stretch of time we turned into frames
  let audio = null;
  try {
    status("Reading audio…");
    const ab = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await file.arrayBuffer());
    if (ab && ab.length && hasSound(ab)) audio = { buffer: ab, seconds: n / fps };
  } catch (e) { console.info("no usable audio track:", e && e.message); }
  return { frames: out, frameMs: 1000 / fps, audio };
}

function hasSound(ab) {
  for (let ch = 0; ch < ab.numberOfChannels; ch++) {
    const d = ab.getChannelData(ch);
    for (let i = 0; i < d.length; i += 64) if (Math.abs(d[i]) > 1e-4) return true;
  }
  return false;
}

/** Pick an audio encoder config: AAC first (what X expects), Opus as a fallback. */
async function pickAudio(sampleRate, numberOfChannels) {
  if (typeof AudioEncoder === "undefined") return null;
  for (const [codec, mux] of [["mp4a.40.2", "aac"], ["opus", "opus"]]) {
    const cfg = { codec, sampleRate, numberOfChannels, bitrate: 160_000 };
    try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return { cfg, mux }; } catch {}
  }
  return null;
}

/** Encode the first `seconds` of an AudioBuffer into the muxer. */
async function encodeAudio(muxer, pick, ab, seconds) {
  const sr = ab.sampleRate, chs = pick.cfg.numberOfChannels;
  const total = Math.min(ab.length, Math.round(seconds * sr));
  let failed = null;
  const enc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => (failed = e) });
  enc.configure(pick.cfg);
  const block = 4096;
  for (let off = 0; off < total; off += block) {
    const len = Math.min(block, total - off);
    const planes = new Float32Array(len * chs);
    for (let c = 0; c < chs; c++) planes.set(ab.getChannelData(Math.min(c, ab.numberOfChannels - 1)).subarray(off, off + len), c * len);
    const data = new AudioData({ format: "f32-planar", sampleRate: sr, numberOfFrames: len, numberOfChannels: chs, timestamp: Math.round((off / sr) * 1e6), data: planes });
    enc.encode(data);
    data.close();
    if (enc.encodeQueueSize > 16) await new Promise((res) => setTimeout(res, 0));
  }
  await enc.flush();
  enc.close();
  if (failed) throw failed;
}

async function loadFile(file) {
  if (!file) return;
  status("Reading file…");
  try {
    const isGif = file.type === "image/gif" || /\.gif$/i.test(file.name);
    const r = isGif ? await loadGIF(file) : await loadVideo(file);
    state.frames = r.frames; state.frameMs = r.frameMs; state.audio = r.audio || null;
    updateResNote();
    state.name = file.name.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_").slice(0, 40) || "glyph";
    $("srcinfo").textContent = `${file.name} · ${r.frames.length} frames · ${Math.round(r.frameMs)} ms each` + (state.audio ? " · 🔊 audio" : "");
    $("keepAudioRow").style.display = state.audio ? "flex" : "none";
    $("drop").classList.add("loaded");
    $("render").disabled = false;
    schedulePreview(true);
  } catch (e) { status("⚠ " + e.message); console.error(e); }
}

// ---------------------------------------------------------------- preview
let previewTimer = null, needRebuild = true;
function schedulePreview(rebuild) {
  if (rebuild) needRebuild = true;
  syncLabels();
  saveSettings();
  clearTimeout(previewTimer);
  previewTimer = setTimeout(preview, 180);
}
function rebuild(k = 1) {
  const o = readOpts(k);
  state.seq = new Sequence(state.frames, state.frameMs, o);
  if (state.renderer && state.renderer.dispose) state.renderer.dispose();
  const seed = parseInt($("seed").value) || 1;
  state.renderer = null;
  if (USE_GPU) {
    try { state.renderer = new GPURenderer(state.seq, currentTheme(), seed, o); }
    catch (e) { console.warn("GPU renderer failed, using CPU:", e); }
  }
  if (!state.renderer) state.renderer = new Renderer(state.seq, currentTheme(), seed, o);
  needRebuild = false;
}
async function preview() {
  if (!state.frames || state.busy) return;
  if (needRebuild) rebuild();
  const r = state.renderer;
  const i = Math.round(parseFloat($("pos").value) * (r.count - 1));
  const t0 = performance.now();
  const img = r.frame(i);
  const cv = $("view");
  cv.width = r.W; cv.height = r.H;
  if (img instanceof ImageData) cv.getContext("2d").putImageData(img, 0, 0);
  else cv.getContext("2d").drawImage(img, 0, 0);
  $("capgo").disabled = false;
  const ms = performance.now() - t0;
  const k = parseFloat($("res").value) || 1;
  status(`Preview frame ${i + 1}/${r.count} · ${state.seq.fps} fps · ${Math.round(ms)} ms per frame${r.gpu ? " (GPU)" : ""} · full loop at this resolution ≈ ${Math.round((ms * r.count * k * k) / 1000)} s`);
}

// ---------------------------------------------------------------- export
async function pickCodec(W, H, fps) {
  if (typeof VideoEncoder === "undefined") return null;
  const big = W * H > 1920 * 1088;
  const bitrate = Math.round(8_000_000 * Math.max(1, (W * H) / (1280 * 720)) ** 0.75);
  for (const codec of big ? ["avc1.640033", "avc1.640032", "avc1.4d0033"] : ["avc1.640028", "avc1.4d0028", "avc1.42001f"]) {
    const cfg = { codec, width: W, height: H, bitrate, framerate: fps };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch {}
  }
  return null;
}

// ---------------------------------------------------------------- parallel rendering (Web Workers)
function workerCount(bytesPerCopy, shared) {
  const cores = navigator.hardwareConcurrency || 4;
  let n = Math.max(1, Math.min(8, cores - 1));
  if (!shared) n = Math.max(1, Math.min(n, Math.floor((600 * 2 ** 20) / Math.max(1, bytesPerCopy))));  // cap copied memory
  return n;
}

/** Render frames 0..N-1 on several workers; onFrame(i, ImageData) is awaited strictly in order. */
async function renderParallel(opts, theme, seed, N, onFrame) {
  const fr = state.frames, n = fr.length, { w, h, cw, ch } = fr[0];
  const shared = typeof SharedArrayBuffer !== "undefined" && self.crossOriginIsolated;
  const Buf = shared ? SharedArrayBuffer : ArrayBuffer;
  const lumBuf = new Buf(n * w * h), lum = new Uint8Array(lumBuf);
  fr.forEach((f, k) => lum.set(f.lum, k * w * h));
  let rgbBuf = null;
  if (opts.original) {
    rgbBuf = new Buf(n * cw * ch * 4);
    const rgb = new Uint8ClampedArray(rgbBuf);
    fr.forEach((f, k) => rgb.set(f.rgb, k * cw * ch * 4));
  }
  const count = workerCount(lumBuf.byteLength + (rgbBuf ? rgbBuf.byteLength : 0), shared);
  const workers = Array.from({ length: count }, () => new Worker(new URL("./worker.js", import.meta.url), { type: "module" }));
  const kill = () => workers.forEach((wk) => wk.terminate());
  try {
    // init all workers (each builds the same layout from the same seed, so output is identical to single-threaded)
    await Promise.all(workers.map((wk) => new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error("render worker didn't start")), 20000);
      wk.onmessage = (e) => { if (e.data.type === "ready") { clearTimeout(to); res(); } else if (e.data.type === "error") { clearTimeout(to); rej(new Error(e.data.message)); } };
      wk.onerror = (e) => { clearTimeout(to); rej(new Error(e.message || "render worker failed")); };
      wk.postMessage({ type: "init", n, w, h, cw, ch, lumBuf, rgbBuf, frameMs: state.frameMs, opts, theme, seed });
    })));
    status(`Rendering on ${count} cores…`);
    await new Promise((resolve, reject) => {
      let nextDispatch = 0, nextEmit = 0, emitting = false;
      const results = new Map(), idle = [...workers], maxAhead = count * 2;
      const pump = () => {
        while (idle.length && nextDispatch < N && nextDispatch - nextEmit < maxAhead) idle.pop().postMessage({ type: "frame", i: nextDispatch++ });
      };
      const emit = async () => {
        if (emitting) return;
        emitting = true;
        try {
          while (results.has(nextEmit)) {
            const img = results.get(nextEmit); results.delete(nextEmit);
            await onFrame(nextEmit, img, count);
            nextEmit++;
            pump();
          }
          if (nextEmit === N) resolve();
        } catch (err) { reject(err); return; } finally { emitting = false; }
        if (results.has(nextEmit)) emit();
      };
      for (const wk of workers) {
        wk.onmessage = (e) => {
          const m = e.data;
          if (m.type === "frame") { results.set(m.i, new ImageData(new Uint8ClampedArray(m.buf), m.w, m.h)); idle.push(wk); pump(); emit(); }
          else if (m.type === "error") reject(new Error(m.message));
        };
        wk.onerror = (e) => reject(new Error(e.message || "render worker failed"));
      }
      pump();
    });
  } finally { kill(); }
  return count;
}

async function renderLoop() {
  if (!state.frames || state.busy) return;
  state.busy = true; $("render").disabled = true;
  try {
    const k = parseFloat($("res").value) || 1;
    rebuild(k);
    needRebuild = true;   // the next preview goes back to fast 720p
    const r = state.renderer, N = r.count, W = r.W, H = r.H, fps = state.seq.fps;
    const theme = currentTheme(), seed = $("seed").value;
    const base = `${state.name}_${theme}_s${seed}`;

    // MP4 (WebCodecs)
    const cfg = await pickCodec(W, H, fps);
    let muxer = null, enc = null;
    let apick = null, audioNote = "";
    const wantAudio = state.audio && $("keepAudio").checked;
    if (cfg && wantAudio) {
      apick = await pickAudio(state.audio.buffer.sampleRate, Math.min(2, state.audio.buffer.numberOfChannels));
      if (!apick) audioNote = " (this browser can't encode audio, so the MP4 is silent)";
      else if (apick.mux === "opus") audioNote = " (audio saved as Opus: X may reject it; Chrome or Edge on Mac/Windows gives AAC)";
    }
    if (cfg) {
      muxer = new Muxer({
        target: new ArrayBufferTarget(), video: { codec: "avc", width: W, height: H }, fastStart: "in-memory",
        ...(apick ? { audio: { codec: apick.mux, sampleRate: state.audio.buffer.sampleRate, numberOfChannels: apick.cfg.numberOfChannels } } : {}),
      });
      enc = new VideoEncoder({ output: (ch, meta) => muxer.addVideoChunk(ch, meta), error: (e) => console.error(e) });
      enc.configure(cfg);
    }
    // GIF (downscaled)
    const gw = Math.min(W, parseInt($("gifW").value)), gh = Math.round((H * gw) / W);
    const gcv = makeCanvas(gw, gh), gctx = gcv.getContext("2d", { willReadFrequently: true });
    const full = makeCanvas(W, H), fctx = full.getContext("2d");
    const view = $("view"), vctx = view.getContext("2d");
    view.width = W; view.height = H;
    const gifFrames = [];
    const t0 = performance.now();
    let cores = 1;
    const onFrame = async (i, img, c) => {
      // img is ImageData (CPU renderers) or a canvas (GPU renderer)
      let srcCanvas = full;
      if (img instanceof ImageData) fctx.putImageData(img, 0, 0); else srcCanvas = img;
      vctx.drawImage(srcCanvas, 0, 0);
      if (enc) {
        const vf = new VideoFrame(srcCanvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
        enc.encode(vf, { keyFrame: i % 48 === 0 });
        vf.close();
        while (enc.encodeQueueSize > 4) await new Promise((res) => setTimeout(res, 5));
      }
      gctx.imageSmoothingQuality = "high";
      gctx.drawImage(srcCanvas, 0, 0, gw, gh);
      gifFrames.push(gctx.getImageData(0, 0, gw, gh).data);
      const el = (performance.now() - t0) / 1000, eta = (el / (i + 1)) * (N - i - 1);
      progress((i + 1) / N, `Rendering frame ${i + 1}/${N} · ${c === "gpu" ? "GPU · " : c > 1 ? `${c} cores · ` : ""}${Math.round(eta)} s left`);
    };
    // workers only pay off with 3+ cores (one stays free for encoding and the page)
    const parallelOK = !r.gpu && typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && (navigator.hardwareConcurrency || 4) >= 3;
    let done = false;
    if (r.gpu) {
      cores = "gpu";
      for (let i = 0; i < N; i++) {
        await onFrame(i, r.frame(i), "gpu");
        if (i % 2 === 1) await new Promise((res) => setTimeout(res, 0));   // let the page repaint
      }
      done = true;
    }
    if (parallelOK) {
      try { cores = await renderParallel(state.seq.o ? { ...state.seq.o, fixed: state.seq.placement() } : null, theme, parseInt(seed) || 1, N, onFrame); done = true; }
      catch (err) {
        if (gifFrames.length) throw err;   // frames were already encoded: don't mix in a second pass
        console.warn("parallel render failed, falling back to one core:", err);
      }
    }
    if (!done) {
      cores = 1;
      const cpu = r.gpu ? new Renderer(state.seq, theme, parseInt(seed) || 1, state.seq.o) : r;
      for (let i = 0; i < N; i++) {
        await onFrame(i, cpu.frame(i), 1);
        await new Promise((res) => setTimeout(res, 0));
      }
    }
    const out = [];
    if (enc) {
      await enc.flush();
      if (apick) {
        progress(1, "Adding audio…");
        try { await encodeAudio(muxer, apick, state.audio.buffer, N / fps); }
        catch (e) { console.warn("audio encode failed:", e); audioNote = " (audio couldn't be encoded, so the MP4 is silent)"; }
      }
      muxer.finalize();
      out.push({ name: `${base}.mp4`, blob: new Blob([muxer.target.buffer], { type: "video/mp4" }) });
    }
    progress(1, "Encoding GIF…");
    await new Promise((res) => setTimeout(res, 0));
    // shared palette from a sample of frames
    const step = Math.max(1, Math.floor(N / 8)), parts = [];
    for (let i = 0; i < N; i += step) parts.push(gifFrames[i]);
    const sample = new Uint8ClampedArray(parts.reduce((a, p) => a + p.length, 0));
    let off = 0; for (const p of parts) { sample.set(p, off); off += p.length; }
    const palette = quantize(sample, 256);
    const gif = GIFEncoder();
    const delay = Math.round(1000 / fps);
    gifFrames.forEach((px, i) => gif.writeFrame(applyPalette(px, palette), gw, gh, i === 0 ? { palette, delay, repeat: 0 } : { palette, delay }));
    gif.finish();
    out.push({ name: `${base}.gif`, blob: new Blob([gif.bytes()], { type: "image/gif" }) });
    showResults(out, (performance.now() - t0) / 1000, !!enc, cores, apick && !audioNote.includes("silent") ? (apick.mux === "aac" ? " With audio." : "") + audioNote : audioNote);
  } catch (e) { status("⚠ " + e.message); console.error(e); }
  finally { state.busy = false; $("render").disabled = false; }
}

function showResults(files, secs, hasMp4, cores = 1, audioNote = "") {
  const box = $("results");
  box.innerHTML = "";
  for (const f of files) {
    const url = URL.createObjectURL(f.blob);
    const mb = f.blob.size / 1e6;
    if (f.name.endsWith(".mp4")) {
      const v = document.createElement("video");
      v.src = url; v.loop = true; v.autoplay = true; v.muted = true; v.playsInline = true; v.controls = true;
      box.appendChild(v);
    }
    const a = document.createElement("a");
    a.href = url; a.download = f.name; a.className = "dl";
    a.textContent = `⬇ ${f.name} · ${mb.toFixed(1)} MB` + (f.name.endsWith(".gif") && mb > 15 ? "  (over X's 15 MB GIF limit: lower GIF width)" : "");
    box.appendChild(a);
  }
  status(`Done in ${Math.round(secs)} s${cores === "gpu" ? " on the GPU" : cores > 1 ? ` on ${cores} cores` : ""}.` + (hasMp4 ? " Post the MP4 on X: it loops like a GIF and looks sharper." : " This browser can't encode MP4 (try Chrome or Edge), so you got the GIF only.") + audioNote);
}

// ---------------------------------------------------------------- ui helpers
function status(t) { $("status").textContent = t; }
function progress(f, t) { $("bar").style.width = `${Math.round(f * 100)}%`; status(t); }

for (const id of sliders) $(id).addEventListener("input", () => schedulePreview(id !== "pos" && id !== "gifW"));
for (const id of ["aspect", "bg"]) $(id).addEventListener("change", () => schedulePreview(true));
function updateFitUI() {
  const orig = $("aspect").value === "orig";
  for (const id of ["fill", "cx", "cy"]) { $(id).disabled = orig; $(id).closest("label").style.opacity = orig ? 0.35 : 1; }
  $("fithint").style.display = orig ? "block" : "none";
}
$("aspect").addEventListener("change", updateFitUI);
$("res").addEventListener("change", () => { saveSettings(); updateResNote(); });
function updateResNote() {
  const k = parseFloat($("res").value) || 1;
  const [w, h] = baseCanvas().map((n) => Math.max(2, Math.round((n * k) / 2) * 2));
  const pending = $("aspect").value === "orig" && !state.srcAR;
  $("resnote").textContent = (pending ? "matches your upload's ratio" : `${w}×${h}`) + (k > 1 ? ` · renders about ${Math.round(k * k * 10) / 10}× slower than 720p` : "");
}
$("aspect").addEventListener("change", updateResNote);
updateResNote();
updateFitUI();
$("seed").addEventListener("change", () => schedulePreview(true));
$("reset").onclick = () => {
  try { localStorage.removeItem(STORE); } catch {}
  applySettings(DEFAULTS);
  updateFitUI(); updateResNote();
  schedulePreview(true);
};
$("dice").onclick = () => { $("seed").value = Math.floor(Math.random() * 99999); schedulePreview(true); };
$("render").onclick = renderLoop;
$("file").addEventListener("change", (e) => loadFile(e.target.files[0]));
const drop = $("drop");
drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); loadFile(e.dataTransfer.files[0]); });
syncLabels();

// ---------------------------------------------------------------- text-art caption
const AI_STORE = "glyphfauna.ai.v1";
try {
  const ai = JSON.parse(localStorage.getItem(AI_STORE) || "null");
  if (ai) { $("aiprov").value = ai.provider || "gemini"; $("aikey").value = ai.key || ""; $("aimodel").value = ai.model || ""; }
  if (!ai || !ai.key) $("capset").open = true;
} catch {}
const saveAI = () => { try { localStorage.setItem(AI_STORE, JSON.stringify({ provider: $("aiprov").value, key: $("aikey").value.trim(), model: $("aimodel").value.trim() })); } catch {} };
for (const id of ["aiprov", "aikey", "aimodel"]) $(id).addEventListener("change", saveAI);
$("capgo").onclick = async () => {
  const out = $("capout"), btn = $("capgo");
  saveAI();
  btn.disabled = true; out.className = ""; out.textContent = "…"; $("caplen").textContent = "";
  try {
    const r = await captionFromCanvas($("view"), { provider: $("aiprov").value, key: $("aikey").value.trim(), model: $("aimodel").value.trim() });
    out.textContent = r.caption; out.className = "has"; out.title = `Click to copy · ${r.model}`;
    $("caplen").textContent = `${r.xlen}/280 on X`;
    $("capcopy").disabled = false;
  } catch (e) {
    out.textContent = "⚠ " + e.message; out.className = "err";
  } finally { btn.disabled = false; }
};
const copyCap = async () => {
  const t = $("capout").textContent;
  if (!$("capout").classList.contains("has")) return;
  try { await navigator.clipboard.writeText(t); $("capcopy").textContent = "Copied ✓"; setTimeout(() => ($("capcopy").textContent = "Copy"), 1200); } catch {}
};
$("capcopy").onclick = copyCap;
$("capout").onclick = copyCap;

// fonts must be ready before glyphs are drawn
await Promise.all([document.fonts.load('300 16px JBM'), document.fonts.load('400 16px JBM')]);
status("Drop a GIF or short video to start.");

// expose for automated tests
window.glyph = { state, loadFile, preview, renderLoop };
