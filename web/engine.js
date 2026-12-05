// glyphfauna engine: browser port of render.py (sequence subjects).
// Everything runs on the visitor's machine; no server.

export const GLYPHS = "0889SX8X0S9631@%4d";
const GRID_OX = 12, GRID_OY = 0;

const A = (...v) => v;
const mul = (v, k) => v.map((x) => x * k);
export const THEMES = {
  ocean: {
    bg_top: A(0, 0.028, 0.12), bg_bot: A(0, 0.006, 0.03), bg_var_ch: 2,
    leak: A(0.05, 0.35, 0.9), leak_wide: A(0, 0.04, 0.12),
    halo_far: mul([0, 0.26, 0.34], 0.85), halo_near: mul([0.1, 0.42, 0.5], 0.75),
    core: A(0.75, 0.92, 1), wash: A(0.92, 0.97, 1),
    tints: [A(0.56, 0.7, 0.78), A(0.18, 0.4, 0.9), A(0.58, 0.4, 0.48), A(0.86, 0.91, 0.96)],
    dots: [A(0.06, 0.2, 0.1), A(0.2, 0.05, 0.04), A(0.05, 0.12, 0.32), A(0.14, 0.16, 0.2)],
    glyphs: [A(0.78, 0.84, 0.88), A(0.93, 0.4, 0.26), A(0.3, 0.48, 0.78), A(1, 1, 1)],
    hot_glyph: A(0.52, 0.62, 0.72), swatch: "#7fd3ff",
  },
  rose: {
    bg_top: A(0.035, 0, 0.03), bg_bot: A(0.01, 0, 0.01), bg_var_ch: 0,
    leak: A(0.55, 0.05, 0.4), leak_wide: A(0.06, 0, 0.05),
    halo_far: mul([0.34, 0.02, 0.24], 0.85), halo_near: mul([0.6, 0.1, 0.42], 0.75),
    core: A(1, 0.8, 0.95), wash: A(1, 0.92, 0.98),
    tints: [A(0.8, 0.56, 0.72), A(0.9, 0.18, 0.62), A(0.58, 0.44, 0.78), A(0.96, 0.86, 0.93)],
    dots: [A(0.22, 0.03, 0.15), A(0.1, 0.03, 0.22), A(0.03, 0.15, 0.17), A(0.16, 0.12, 0.15)],
    glyphs: [A(0.92, 0.82, 0.88), A(0.4, 0.88, 0.95), A(0.78, 0.26, 0.62), A(1, 1, 1)],
    hot_glyph: A(0.72, 0.5, 0.64), swatch: "#ff7ac8",
  },
  violet: {
    bg_top: A(0.026, 0, 0.036), bg_bot: A(0.008, 0, 0.012), bg_var_ch: 2,
    leak: A(0.4, 0.08, 0.6), leak_wide: A(0.04, 0, 0.06),
    halo_far: mul([0.26, 0.03, 0.36], 0.85), halo_near: mul([0.52, 0.14, 0.66], 0.75),
    core: A(0.98, 0.84, 1), wash: A(1, 0.92, 1),
    tints: [A(0.8, 0.58, 0.86), A(0.72, 0.22, 0.88), A(0.52, 0.46, 0.88), A(0.96, 0.88, 0.99)],
    dots: [A(0.16, 0.03, 0.22), A(0.05, 0.18, 0.1), A(0.08, 0.05, 0.24), A(0.14, 0.11, 0.17)],
    glyphs: [A(0.92, 0.85, 0.96), A(0.62, 0.98, 0.62), A(0.66, 0.32, 0.9), A(1, 1, 1)],
    hot_glyph: A(0.66, 0.5, 0.76), deep: A(0.3, 0.06, 0.42), swatch: "#c48cff",
  },
  ember: {
    bg_top: A(0.03, 0.01, 0.004), bg_bot: A(0.01, 0.003, 0.002), bg_var_ch: 0,
    leak: A(0.6, 0.22, 0.04), leak_wide: A(0.06, 0.02, 0),
    halo_far: mul([0.34, 0.1, 0.01], 0.85), halo_near: mul([0.62, 0.26, 0.04], 0.75),
    core: A(1, 0.9, 0.72), wash: A(1, 0.95, 0.85),
    tints: [A(0.82, 0.62, 0.46), A(0.95, 0.42, 0.08), A(0.7, 0.36, 0.3), A(0.97, 0.9, 0.8)],
    dots: [A(0.22, 0.08, 0.02), A(0.18, 0.03, 0.02), A(0.04, 0.1, 0.2), A(0.15, 0.13, 0.11)],
    glyphs: [A(0.92, 0.86, 0.78), A(0.4, 0.7, 0.98), A(0.88, 0.4, 0.14), A(1, 1, 1)],
    hot_glyph: A(0.7, 0.56, 0.44), swatch: "#ffa24a",
  },
  aurora: {
    bg_top: A(0, 0.028, 0.03), bg_bot: A(0, 0.008, 0.012), bg_var_ch: 1,
    leak: A(0.1, 0.7, 0.45), leak_wide: A(0, 0.08, 0.06),
    halo_far: mul([0.02, 0.32, 0.2], 0.85), halo_near: mul([0.1, 0.58, 0.4], 0.75),
    core: A(0.82, 1, 0.9), wash: A(0.92, 1, 0.95),
    tints: [A(0.54, 0.8, 0.7), A(0.1, 0.85, 0.55), A(0.5, 0.44, 0.78), A(0.86, 0.97, 0.92)],
    dots: [A(0.04, 0.22, 0.12), A(0.14, 0.05, 0.2), A(0.03, 0.14, 0.2), A(0.12, 0.16, 0.14)],
    glyphs: [A(0.82, 0.92, 0.86), A(0.78, 0.5, 0.98), A(0.2, 0.72, 0.55), A(1, 1, 1)],
    hot_glyph: A(0.52, 0.7, 0.6), swatch: "#5cf0a8",
  },
};

// "original": colours come from the source itself; theme values are derived from its average colour
THEMES.original = { swatch: "conic-gradient(#ff6a6a,#ffd36a,#6aff9a,#6ad8ff,#b06aff,#ff6a6a)", derived: true };

function complement(c) {
  const inv = c.map((v) => 1 - v), m = Math.max(...inv);
  if (m < 0.08) return [0.6, 0.9, 1];
  return inv.map((v) => 0.25 + 0.75 * (v / m));
}
export function originalTheme(avg) {
  const mix = (c, t, k) => c.map((v, i) => v * (1 - k) + t[i] * k);
  const W1 = [1, 1, 1], comp = complement(avg);
  const mx = avg.indexOf(Math.max(...avg));
  return {
    source: true, avg,
    bg_top: avg.map((v) => v * 0.035), bg_bot: avg.map((v) => v * 0.01), bg_var_ch: mx,
    leak: avg.map((v) => v * 0.5), leak_wide: avg.map((v) => v * 0.05),
    halo_far: avg.map((v) => v * 0.3), halo_near: avg.map((v) => v * 0.5),
    core: mix(avg, W1, 0.75), wash: mix(avg, W1, 0.85),
    tints: [avg, avg, avg, avg],
    dots: [avg.map((v) => v * 0.2), comp.map((v) => v * 0.15), avg.map((v) => v * 0.12), [0.14, 0.14, 0.16]],
    glyphs: [mix(avg, W1, 0.8), comp, avg.map((v) => v * 0.75), W1],
    hot_glyph: mix(avg, [0.55, 0.55, 0.6], 0.55), deep: avg.map((v) => v * 0.3),
  };
}

/** Saturation-weighted average colour of the bright subject across frames, normalised to max channel = 1. */
export function averageColor(frames, thresh) {
  let r = 0, g = 0, b = 0, ws = 0;
  const step = Math.max(1, Math.floor(frames.length / 12));
  for (let k = 0; k < frames.length; k += step) {
    const f = frames[k];
    for (let y = 0; y < f.ch; y++) for (let x = 0; x < f.cw; x++) {
      const L = f.lum[Math.min(f.h - 1, y * 2) * f.w + Math.min(f.w - 1, x * 2)] / 255;
      if (L <= thresh) continue;
      const p = (y * f.cw + x) * 4, cr = f.rgb[p], cg = f.rgb[p + 1], cb = f.rgb[p + 2];
      const mxc = Math.max(cr, cg, cb), mnc = Math.min(cr, cg, cb);
      const w = L * (0.15 + (mxc ? (mxc - mnc) / mxc : 0));
      r += cr * w; g += cg * w; b += cb * w; ws += w;
    }
  }
  if (!ws) return [1, 1, 1];
  const c = [r / ws, g / ws, b / ws], m = Math.max(...c, 1);
  return c.map((v) => v / m);
}

// ------------------------------------------------------------------ random
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    u: (lo = 0, hi = 1) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo)), // [lo, hi)
    choice: (p) => { const x = next(); let acc = 0; for (let i = 0; i < p.length; i++) { acc += p[i]; if (x < acc) return i; } return p.length - 1; },
    normal: (sd) => { let u = 0, v = 0; while (u === 0) u = next(); v = next(); return sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); },
  };
  return r;
}

// ------------------------------------------------------------------ blur
function boxesForGauss(sigma, n = 3) {
  const wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
  const sizes = [];
  for (let i = 0; i < n; i++) sizes.push(i < m ? wl : wu);
  return sizes.map((s) => (s - 1) / 2);
}
function boxH(src, dst, W, H, r) {
  const iarr = 1 / (r + r + 1);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[row + Math.min(W - 1, Math.max(0, k))];
    for (let x = 0; x < W; x++) {
      dst[row + x] = acc * iarr;
      const add = src[row + Math.min(W - 1, x + r + 1)];
      const sub = src[row + Math.max(0, x - r)];
      acc += add - sub;
    }
  }
}
function boxV(src, dst, W, H, r) {
  const iarr = 1 / (r + r + 1);
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[Math.min(H - 1, Math.max(0, k)) * W + x];
    for (let y = 0; y < H; y++) {
      dst[y * W + x] = acc * iarr;
      acc += src[Math.min(H - 1, y + r + 1) * W + x] - src[Math.max(0, y - r) * W + x];
    }
  }
}
function kernelBlur(src, dst, W, H, sigma, tmp) {
  const rad = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float32Array(rad * 2 + 1);
  let s = 0;
  for (let i = -rad; i <= rad; i++) { k[i + rad] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + rad]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let a = 0;
    for (let i = -rad; i <= rad; i++) a += src[y * W + Math.min(W - 1, Math.max(0, x + i))] * k[i + rad];
    tmp[y * W + x] = a;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let a = 0;
    for (let i = -rad; i <= rad; i++) a += tmp[Math.min(H - 1, Math.max(0, y + i)) * W + x] * k[i + rad];
    dst[y * W + x] = a;
  }
}
const scratch = new Map();
function buf(key, n) { let b = scratch.get(key); if (!b || b.length !== n) { b = new Float32Array(n); scratch.set(key, b); } return b; }
/** gaussian blur (returns new array) */
export function gauss(src, W, H, sigma) {
  const n = W * H, out = new Float32Array(n), t = buf("t", n);
  if (sigma < 1.2) { kernelBlur(src, out, W, H, sigma, t); return out; }
  const boxes = boxesForGauss(sigma, 3);
  const a = buf("a", n); a.set(src);
  for (const r of boxes) { boxH(a, t, W, H, r); boxV(t, a, W, H, r); }
  out.set(a);
  return out;
}

// ------------------------------------------------------------------ source
/** frames: array of {lum: Float32Array, w, h}; returns subject helper bound to a canvas size */
export function measureSubject(frames, thresh) {
  const { w, h } = frames[0];
  const acc = new Uint8Array(w * h), t8 = thresh * 255;
  for (const f of frames) for (let i = 0; i < acc.length; i++) if (f.lum[i] > acc[i]) acc[i] = f.lum[i];
  const xs = [], ys = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (acc[y * w + x] > t8) { xs.push(x); ys.push(y); }
  if (!xs.length) return { cx: w / 2, cy: h / 2, bw: w / 2, bh: h / 2 };
  const pct = (arr, p) => { const s = Float64Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor((p / 100) * (s.length - 1)))]; };
  const x0 = pct(xs, 1), x1 = pct(xs, 99), y0 = pct(ys, 1), y1 = pct(ys, 99);
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, bw: Math.max(8, x1 - x0), bh: Math.max(8, y1 - y0) };
}

export class Sequence {
  constructor(frames, frameMs, opts) {
    this.frames = frames; this.frameMs = frameMs; this.o = opts;
    this.W = opts.canvas[0]; this.H = opts.canvas[1];
    this.interp = opts.interp;
    this.count = frames.length * this.interp;
    const fx = opts.fixed;   // placement precomputed on the main thread (used by render workers)
    if (fx) {
      Object.assign(this, { scale: fx.scale, dw: fx.dw, dh: fx.dh, ox: fx.ox, oy: fx.oy });
    } else {
      const m = measureSubject(frames, opts.threshold[0]);
      // "original" format: the whole source frame fills the canvas exactly, as it was framed
      const scale = opts.fitSource ? this.W / frames[0].w : Math.min((this.W * opts.fill) / m.bw, (this.H * 0.8) / m.bh);
      this.scale = scale;
      this.dw = frames[0].w * scale; this.dh = frames[0].h * scale;
      this.ox = opts.fitSource ? 0 : this.W * opts.center[0] - m.cx * scale;
      this.oy = opts.fitSource ? 0 : this.H * opts.center[1] - m.cy * scale;
      if (opts.fitSource) { this.dw = this.W; this.dh = this.H; }
    }
    this.fps = Math.round((1000 / frameMs) * this.interp * 100) / 100;
    const { w, h } = frames[0];
    this.srcCanvas = makeCanvas(w, h);
    this.placeCanvas = makeCanvas(this.W, this.H);
    this.original = !!opts.original && !!frames[0].rgb;
    if (this.original) {
      this.avg = fx && fx.avg ? fx.avg : averageColor(frames, opts.threshold[0]);
      this.rgbCanvas = makeCanvas(frames[0].cw, frames[0].ch);
      this.colorCanvas = makeCanvas(this.W, this.H);
    }
  }
  placement() { return { scale: this.scale, dw: this.dw, dh: this.dh, ox: this.ox, oy: this.oy, avg: this.avg || null }; }
  shape(i) {
    const { frames, interp, W, H, o } = this;
    const n = frames.length;
    const k = Math.floor(i / interp), f = (i % interp) / interp;
    const a = frames[k % n], b = frames[(k + 1) % n];
    const { w, h } = a;
    // blend at source resolution, then place via canvas scaling (bilinear)
    const sctx = this.srcCanvas.getContext("2d");
    const id = sctx.createImageData(w, h);
    for (let p = 0; p < w * h; p++) {
      const v = Math.round(a.lum[p] * (1 - f) + b.lum[p] * f);
      id.data[p * 4] = id.data[p * 4 + 1] = id.data[p * 4 + 2] = v; id.data[p * 4 + 3] = 255;
    }
    sctx.putImageData(id, 0, 0);
    const pctx = this.placeCanvas.getContext("2d", { willReadFrequently: true });
    pctx.fillStyle = "#000"; pctx.fillRect(0, 0, W, H);
    pctx.imageSmoothingEnabled = true; pctx.imageSmoothingQuality = "high";
    pctx.drawImage(this.srcCanvas, this.ox, this.oy, this.dw, this.dh);
    const pd = pctx.getImageData(0, 0, W, H).data;
    const N = W * H, L = new Float32Array(N), M = new Float32Array(N);
    const [lo, hi0] = o.threshold, hi = Math.max(hi0, lo + 0.02);
    for (let p = 0; p < N; p++) {
      const v = pd[p * 4] / 255; L[p] = v;
      M[p] = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    }
    // heat: brightness, faded with distance from the shape's centre
    const K = o.k || 1;
    const Lb = gauss(L, W, H, 6 * K);
    let sm = 0, sx = 0, sy = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const m = M[y * W + x]; sm += m; sx += m * x; sy += m * y; }
    const heat = new Float32Array(N);
    const cx = sm ? sx / sm : W / 2, cy = sm ? sy / sm : H / 2, r2 = (o.coreRadius * K) ** 2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const hv = Math.pow(Math.min(1, Math.max(0, (Lb[p] - lo) / (1 - lo))), 1.2);
      heat[p] = hv * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / r2);
    }
    let detail = null;
    if (o.detail > 0) {
      const a1 = gauss(L, W, H, 1.0 * K), a2 = gauss(L, W, H, o.detailRadius * K);
      detail = new Float32Array(N);
      for (let p = 0; p < N; p++) {
        const hp = a1[p] - a2[p];
        detail[p] = M[p] > 0.5 ? Math.min(1, Math.max(0, -hp / o.detailContrast)) : 0;
      }
    }
    let C = null;
    if (this.original) {
      const { cw, ch } = a, rctx = this.rgbCanvas.getContext("2d");
      const cid = rctx.createImageData(cw, ch), d = cid.data;
      for (let p = 0; p < cw * ch * 4; p += 4) {
        d[p] = a.rgb[p] * (1 - f) + b.rgb[p] * f;
        d[p + 1] = a.rgb[p + 1] * (1 - f) + b.rgb[p + 1] * f;
        d[p + 2] = a.rgb[p + 2] * (1 - f) + b.rgb[p + 2] * f;
        d[p + 3] = 255;
      }
      rctx.putImageData(cid, 0, 0);
      const cctx = this.colorCanvas.getContext("2d", { willReadFrequently: true });
      cctx.fillStyle = "#000"; cctx.fillRect(0, 0, W, H);
      cctx.imageSmoothingEnabled = true; cctx.imageSmoothingQuality = "high";
      cctx.drawImage(this.rgbCanvas, this.ox, this.oy, this.dw, this.dh);
      C = cctx.getImageData(0, 0, W, H).data;
    }
    return { M, heat, detail, C };
  }
}

export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas"); c.width = w; c.height = h; return c;
}

// ------------------------------------------------------------------ layout
export class Layout {
  constructor(W, H, CELL, seed) {
    const R = rng(seed);
    this.gw = Math.floor((W - GRID_OX) / CELL) + 2;
    this.gh = Math.floor((H - GRID_OY) / CELL) + 2;
    const gh = this.gh, gw = this.gw, cw = gw * 2;
    this.cw = cw;
    const grid = (fn, w = gw, T = Float32Array) => { const a = []; for (let r = 0; r < gh; r++) { const row = new T(w); for (let c = 0; c < w; c++) row[c] = fn(); a.push(row); } return a; };
    this.alpha = grid(() => R.u(0.62, 0.92));
    this.shim_ph = grid(() => R.u(0, 2 * Math.PI));
    this.shim_k = grid(() => R.int(1, 4));
    this.tint = grid(() => R.choice([0.82, 0.06, 0.06, 0.06]));
    this.dot_col = grid(() => R.choice([0.45, 0.2, 0.25, 0.1]));
    this.dot_amp = grid(() => R.u(0.3, 1));
    this.dot_ph = grid(() => R.u(0, 2 * Math.PI));
    this.bgvar = grid(() => R.normal(0.006));
    this.on = grid(() => 0, cw, Uint8Array);
    for (let r = 0; r < gh; r++) {
      let c = R.int(0, 3);
      while (c < cw) { const run = R.int(2, 10); for (let j = c; j < Math.min(cw, c + run); j++) this.on[r][j] = 1; c += run + R.int(1, 4); }
    }
    this.base = grid(() => R.int(0, GLYPHS.length), cw);
    this.nchg = grid(() => [0, 0, 1, 2, 3, 4][R.int(0, 6)], cw);
    this.chg_ph = grid(() => R.u(), cw);
    this.seq = grid(() => R.int(0, GLYPHS.length), cw * 4, Uint8Array);
    this.gcol = grid(() => R.choice([0.76, 0.08, 0.07, 0.09]), cw);
    this.galpha = grid(() => R.u(0.7, 1), cw);
    this.stray = grid(() => R.u(), cw);
    this.vis_k = grid(() => [0, 0, 0, 1, 2][R.int(0, 5)], cw);
    this.vis_ph = grid(() => R.u(), cw);
  }
  glyph(r, c, t) {
    const n = this.nchg[r][c];
    if (n === 0) return GLYPHS[this.base[r][c]];
    const i = ((Math.floor(n * t + this.chg_ph[r][c] * n) % n) + n) % n;
    return GLYPHS[this.seq[r][c * 4 + i]];
  }
  visible(r, c, t) {
    const k = this.vis_k[r][c];
    return k === 0 || Math.sin(2 * Math.PI * (k * t + this.vis_ph[r][c])) > -0.55;
  }
}

// ------------------------------------------------------------------ compositor
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Returns ImageData (W x H) for one frame. */
export function compose({ M, heat, detail, C }, th, lay, t, W, H, CELL, opts, frameSeed, textCanvas) {
  const src = th.source && C;
  const N = W * H, ph = 2 * Math.PI * t;
  const black = opts.black, coreGain = opts.coreGain, detailGain = opts.detail;
  const CHAR_W = CELL / 2;
  const K = opts.k || 1;
  const Ms = gauss(M, W, H, 2.0 * K);
  const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);

  // background
  if (!black) {
    for (let y = 0; y < H; y++) {
      const k = y / H;
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        const d = Math.sqrt((x - (W + 10)) ** 2 + (y + 20) ** 2);
        const l1 = Math.exp(-((d / 45) ** 2)), l2 = Math.exp(-((d / 300) ** 2));
        R[p] = th.bg_top[0] * (1 - k) + th.bg_bot[0] * k + l1 * th.leak[0] + l2 * th.leak_wide[0];
        G[p] = th.bg_top[1] * (1 - k) + th.bg_bot[1] * k + l1 * th.leak[1] + l2 * th.leak_wide[1];
        B[p] = th.bg_top[2] * (1 - k) + th.bg_bot[2] * k + l1 * th.leak[2] + l2 * th.leak_wide[2];
        const gy = Math.min(lay.gh - 1, Math.max(0, Math.floor((y - GRID_OY) / CELL)));
        const gx = Math.min(lay.gw - 1, Math.max(0, Math.floor((x - GRID_OX) / CELL)));
        [R, G, B][th.bg_var_ch][p] += lay.bgvar[gy][gx];
      }
    }
    // coloured dots (tiny, so draw them softly by hand)
    for (let r = 0; r < lay.gh; r++) for (let c = 0; c < lay.gw; c++) {
      const x0 = GRID_OX + c * CELL + Math.floor(CELL / 2) - 1, y0 = GRID_OY + r * CELL + Math.floor(CELL / 2) - 1;
      if (x0 < 1 || x0 >= W - 3 || y0 < 1 || y0 >= H - 3) continue;
      const a = lay.dot_amp[r][c] * (0.65 + 0.35 * Math.sin(ph + lay.dot_ph[r][c])) * 1.9;
      const col = th.dots[lay.dot_col[r][c]];
      for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) {
        const w = (dx >= 0 && dx <= 1 && dy >= 0 && dy <= 1) ? 0.62 : 0.1;
        const p = (y0 + dy) * W + x0 + dx;
        R[p] += col[0] * a * w; G[p] += col[1] * a * w; B[p] += col[2] * a * w;
      }
    }
  }

  const pulse = 1 + 0.06 * Math.sin(2 * ph);

  // tile mask: the stepped outline
  const cells = [];
  const Tm = new Float32Array(N), Dt = new Float32Array(N);
  for (let r = 0; r < lay.gh; r++) {
    const y0 = GRID_OY + r * CELL;
    if (y0 >= H) continue;
    for (let c = 0; c < lay.gw; c++) {
      const x0 = GRID_OX + c * CELL - CELL;
      if (x0 >= W || x0 + CELL <= 0) continue;
      const ya = Math.max(y0, 0), yb = Math.min(y0 + CELL, H), xa = Math.max(x0, 0), xb = Math.min(x0 + CELL, W);
      let s = 0, cnt = 0;
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { s += M[y * W + x]; cnt++; }
      const cov = s / cnt;
      if (cov < 0.45) continue;
      let dv = 0;
      if (detail) {
        const vals = [];
        for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) vals.push(detail[y * W + x]);
        vals.sort((p, q) => p - q);
        dv = vals[Math.floor(0.95 * (vals.length - 1))] * detailGain;
      }
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { Tm[y * W + x] = 1; if (dv > 0) Dt[y * W + x] = Math.min(1, dv); }
      cells.push({ r, c, y0, x0, ya, yb, xa, xb, dv });
    }
  }

  // core cloud + halo from the stepped mask
  const coreSrc = new Float32Array(N);
  for (let p = 0; p < N; p++) coreSrc[p] = Tm[p] * heat[p] * (1 - 0.85 * Dt[p]);
  const core = gauss(coreSrc, W, H, 15 * K);
  if (src) {
    // halo takes each tile's own hue (normalised to full brightness) so the glow matches the source
    const hr = new Float32Array(N), hg = new Float32Array(N), hb = new Float32Array(N);
    for (let p = 0; p < N; p++) {
      if (!Tm[p]) continue;
      const c0 = C[p * 4] / 255, c1 = C[p * 4 + 1] / 255, c2 = C[p * 4 + 2] / 255, m = Math.max(c0, c1, c2);
      if (m > 0.05) { hr[p] = c0 / m; hg[p] = c1 / m; hb[p] = c2 / m; } else { hr[p] = th.avg[0]; hg[p] = th.avg[1]; hb[p] = th.avg[2]; }
    }
    const fr = gauss(hr, W, H, 45 * K), fg = gauss(hg, W, H, 45 * K), fb = gauss(hb, W, H, 45 * K);
    const nr = gauss(hr, W, H, 16 * K), ng = gauss(hg, W, H, 16 * K), nb = gauss(hb, W, H, 16 * K);
    for (let p = 0; p < N; p++) {
      core[p] *= coreGain * pulse;
      R[p] += fr[p] * 0.28 + nr[p] * 0.45 + core[p] * th.core[0] * 0.75;
      G[p] += fg[p] * 0.28 + ng[p] * 0.45 + core[p] * th.core[1] * 0.75;
      B[p] += fb[p] * 0.28 + nb[p] * 0.45 + core[p] * th.core[2] * 0.75;
    }
  } else {
    const far = gauss(Tm, W, H, 45 * K), near = gauss(Tm, W, H, 16 * K);
    for (let p = 0; p < N; p++) {
      core[p] *= coreGain * pulse;
      R[p] += far[p] * th.halo_far[0] + near[p] * th.halo_near[0] + core[p] * th.core[0] * 0.75;
      G[p] += far[p] * th.halo_far[1] + near[p] * th.halo_near[1] + core[p] * th.core[1] * 0.75;
      B[p] += far[p] * th.halo_far[2] + near[p] * th.halo_near[2] + core[p] * th.core[2] * 0.75;
    }
  }

  // tiles
  const deep = th.deep || th.tints[1].map((v) => v * 0.35);
  for (const cl of cells) {
    const { r, c, y0, x0, ya, yb, xa, xb, dv } = cl;
    let ls = 0, cnt = 0;
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { ls += Math.min(1, core[y * W + x]); cnt++; }
    const l = ls / cnt;
    let col;
    if (src) {
      // the tile's own average colour from the source, kept at its brightness (with a floor so it still glows)
      let sr = 0, sg = 0, sb = 0, n2 = 0;
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { const q = (y * W + x) * 4; sr += C[q]; sg += C[q + 1]; sb += C[q + 2]; n2++; }
      const c3 = [sr / n2 / 255, sg / n2 / 255, sb / n2 / 255], m = Math.max(...c3);
      const bright = Math.min(1, Math.max(0.28, m * 1.08)) * (0.72 + 0.42 * l) * [1, 0.82, 0.92, 1.12][lay.tint[r][c]];
      col = m > 0.02 ? c3.map((v) => clamp01((v / m) * bright)) : th.avg.map((v) => v * bright);
    } else col = th.tints[lay.tint[r][c]].map((v) => v * (0.5 + 0.55 * l));
    if (dv > 0) { const k = Math.min(1, dv); col = col.map((v, i) => v * (1 - k) + deep[i] * k); }
    const a = lay.alpha[r][c] * (0.88 + 0.12 * Math.sin(lay.shim_k[r][c] * ph + lay.shim_ph[r][c]));
    const hl = col.map((v) => clamp01(v * 1.35 + 0.06));
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
      const p = y * W + x;
      const cc = (CELL >= 6 * K && (y - y0 < K || x - x0 < K)) ? hl : col;
      R[p] = R[p] * (1 - a) + cc[0] * a; G[p] = G[p] * (1 - a) + cc[1] * a; B[p] = B[p] * (1 - a) + cc[2] * a;
    }
  }

  // glyphs (drawn with canvas text, then composited) on their own grid, never smaller than 12px,
  // so characters stay readable even when the tiles are tiny
  const GL = lay.g || lay, GC = lay.gcell || CELL, GCHAR_W = GC / 2;
  {
  const tctx = textCanvas.getContext("2d", { willReadFrequently: true });
  tctx.clearRect(0, 0, W, H);
  tctx.textBaseline = "top";
  const fs = Math.round((18 * GC) / 22);
  const fontL = `300 ${fs}px JBM`, fontR = `400 ${fs}px JBM`;
  const Gc = th.glyphs, cw_ = Math.floor(GCHAR_W);
  for (let r = 0; r < GL.gh; r++) {
    const y0 = GRID_OY + r * GC;
    if (y0 + GC > H) continue;
    for (let c = 0; c < GL.cw; c++) {
      const x0 = Math.floor(GRID_OX - GC + c * GCHAR_W);
      if (x0 < 0 || x0 + GCHAR_W > W) continue;
      const cy_ = y0 + Math.floor(GC / 2), cx_ = x0 + Math.floor(cw_ / 2);
      let s = 0, cnt = 0;
      for (let y = y0; y < y0 + GC; y++) for (let x = x0; x < x0 + cw_; x++) { s += M[y * W + x]; cnt++; }
      const cov = s / cnt;
      const inside = cov > 0.4 && GL.on[r][c];
      let stray = false;
      if (!inside && cov < 0.4 && GL.stray[r][c] < 0.045) {
        let mx = 0;
        const sr = Math.round(18 * K), ya = Math.max(0, y0 - sr), yb = Math.min(H, y0 + GC + sr), xa = Math.max(0, x0 - sr), xb = Math.min(W, x0 + cw_ + sr);
        for (let y = ya; y < yb; y += 2) for (let x = xa; x < xb; x += 2) if (Ms[y * W + x] > mx) mx = Ms[y * W + x];
        stray = mx > 0.3;
      }
      if (!(inside || stray) || !GL.visible(r, c, t)) continue;
      const ch = GL.glyph(r, c, t), gc = GL.gcol[r][c];
      let a = GL.galpha[r][c], col = Gc[gc];
      const pc = cy_ * W + cx_;
      if (stray) { col = GL.stray[r][c] < 0.06 ? Gc[1] : Gc[0]; a *= 0.55; }
      else if (Dt[pc] > 0.5) col = (gc === 1 || gc === 3) ? Gc[1] : Gc[0].map((v) => v * 0.8);
      else if (Math.min(1, core[pc]) > 0.85 && (gc === 0 || gc === 3)) col = th.hot_glyph;
      tctx.font = gc === 3 ? fontR : fontL;
      tctx.fillStyle = `rgba(${Math.round(col[0] * 255)},${Math.round(col[1] * 255)},${Math.round(col[2] * 255)},${a.toFixed(3)})`;
      tctx.fillText(ch, x0 + 0.5, y0 + GC * 0.09);
    }
  }
  const td = tctx.getImageData(0, 0, W, H).data;
  const tA = new Float32Array(N), tR = new Float32Array(N), tG = new Float32Array(N), tB = new Float32Array(N);
  for (let p = 0; p < N; p++) {
    tA[p] = td[p * 4 + 3] / 255;
    tR[p] = td[p * 4] / 255; tG[p] = td[p * 4 + 1] / 255; tB[p] = td[p * 4 + 2] / 255;
  }
  const tAb = gauss(tA, W, H, 0.45 * K);
  const pr = new Float32Array(N), pg = new Float32Array(N), pb = new Float32Array(N);
  for (let p = 0; p < N; p++) { pr[p] = tR[p] * tA[p]; pg[p] = tG[p] * tA[p]; pb[p] = tB[p] * tA[p]; }
  const gr = gauss(pr, W, H, 2.5 * K), gg = gauss(pg, W, H, 2.5 * K), gb = gauss(pb, W, H, 2.5 * K);
  for (let p = 0; p < N; p++) {
    const a = tAb[p];
    R[p] = R[p] * (1 - a) + tR[p] * a + gr[p] * 0.25;
    G[p] = G[p] * (1 - a) + tG[p] * a + gg[p] * 0.25;
    B[p] = B[p] * (1 - a) + tB[p] * a + gb[p] * 0.25;
  }
  } // end glyphs

  for (let p = 0; p < N; p++) {
    // core wash (screen)
    const w = core[p] * 0.5;
    R[p] = 1 - (1 - clamp01(R[p])) * (1 - clamp01(w * th.wash[0]));
    G[p] = 1 - (1 - clamp01(G[p])) * (1 - clamp01(w * th.wash[1]));
    B[p] = 1 - (1 - clamp01(B[p])) * (1 - clamp01(w * th.wash[2]));
  }

  // optics: soft focus, vignette, grain, black crush
  const bR = gauss(R, W, H, 1.6 * K), bG = gauss(G, W, H, 1.6 * K), bB = gauss(B, W, H, 1.6 * K);
  const out = new ImageData(W, H), od = out.data;
  const gR = rng(frameSeed);
  for (let y = 0; y < H; y++) {
    const vy = ((y - H / 2) / (H / 2)) ** 2;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const vig = 1 - 0.28 * (((x - W / 2) / (W / 2)) ** 2 + vy);
      let r = (0.6 * R[p] + 0.4 * bR[p]) * vig, g = (0.6 * G[p] + 0.4 * bG[p]) * vig, b = (0.6 * B[p] + 0.4 * bB[p]) * vig;
      const gk = black ? clamp01(Math.max(r, g, b) * 6) : 1;
      if (gk > 0) { r += gR.normal(0.006) * gk; g += gR.normal(0.006) * gk; b += gR.normal(0.006) * gk; }
      if (black) { r = (r - 0.006) / 0.994; g = (g - 0.006) / 0.994; b = (b - 0.006) / 0.994; }
      od[p * 4] = Math.round(Math.pow(clamp01(r), 1.02) * 255);
      od[p * 4 + 1] = Math.round(Math.pow(clamp01(g), 1.02) * 255);
      od[p * 4 + 2] = Math.round(Math.pow(clamp01(b), 1.02) * 255);
      od[p * 4 + 3] = 255;
    }
  }
  return out;
}

/** Convenience: everything needed to render frame i of a loop. */
export class Renderer {
  constructor(seq, themeName, seed, opts) {
    this.seq = seq; this.seed = seed; this.o = opts;
    this.th = themeName === "original" ? originalTheme(seq.avg || [1, 1, 1]) : THEMES[themeName];
    this.W = seq.W; this.H = seq.H;
    const K = opts.k || 1;
    this.cell = Math.max(2, Math.round(opts.cell * K));
    this.lay = new Layout(this.W, this.H, this.cell, seed);
    // character grid: explicit size if set, otherwise follow the tiles but never below 12px
    const gcell = Math.round((opts.charSize > 0 ? opts.charSize : Math.max(opts.cell, 12)) * K);
    this.lay.gcell = gcell;
    this.lay.g = gcell === this.cell ? this.lay : new Layout(this.W, this.H, gcell, seed + 1);
    this.text = makeCanvas(this.W, this.H);
  }
  get count() { return this.seq.count; }
  frame(i) {
    const shp = this.seq.shape(i);
    return compose(shp, this.th, this.lay, i / this.count, this.W, this.H, this.cell, this.o, this.seed * 1000 + i, this.text);
  }
}
