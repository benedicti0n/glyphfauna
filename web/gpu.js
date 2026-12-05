// GPU renderer (WebGL2): same look as engine.js compose(), but every pass runs as a shader.
// Large blurs run at reduced resolution (they're soft anyway); glyphs come from a pre-drawn atlas.
import { THEMES, GLYPHS, Layout, originalTheme } from "./engine.js";

const OX = 12, OY = 0;
const UNIQUE = [...new Set(GLYPHS)];
const CHAR_INDEX = Object.fromEntries(UNIQUE.map((c, i) => [c, i]));

// ------------------------------------------------------------------ shaders
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
out vec4 o;
uniform vec2 S;            // canvas size (W, H)
ivec2 PX(){ return ivec2(int(gl_FragCoord.x), int(S.y) - 1 - int(gl_FragCoord.y)); }   // top-down pixel
vec2 UV(){ return gl_FragCoord.xy / S; }
vec2 uvAt(vec2 topdown){ return vec2(topdown.x, S.y - topdown.y) / S; }               // top-down point -> uv
`;

const FS = {
  // placed + blended brightness (r) and mask (g)
  src: HEAD + `
uniform sampler2D la, lb; uniform float f; uniform vec4 place; uniform vec2 thr;
void main(){
  vec2 q = (vec2(PX()) + 0.5 - place.xy) / place.zw;
  float L = 0.;
  if (q.x >= 0. && q.y >= 0. && q.x <= 1. && q.y <= 1.) L = mix(texture(la, q).r, texture(lb, q).r, f);
  float hi = max(thr.y, thr.x + 0.02);
  o = vec4(L, clamp((L - thr.x) / (hi - thr.x), 0., 1.), 0., 1.);
}`,
  // placed + blended source colour
  srcc: HEAD + `
uniform sampler2D ca, cb; uniform float f; uniform vec4 place;
void main(){
  vec2 q = (vec2(PX()) + 0.5 - place.xy) / place.zw;
  vec3 c = vec3(0.);
  if (q.x >= 0. && q.y >= 0. && q.x <= 1. && q.y <= 1.) c = mix(texture(ca, q).rgb, texture(cb, q).rgb, f);
  o = vec4(c, 1.);
}`,
  down: HEAD + `
uniform sampler2D t;
void main(){ o = texture(t, gl_FragCoord.xy * 2. / vec2(textureSize(t, 0))); }`,
  blur: HEAD + `
uniform sampler2D t; uniform ivec2 dir; uniform float sigma; uniform int rad;
void main(){
  ivec2 sz = textureSize(t, 0), p = ivec2(gl_FragCoord.xy);
  vec4 acc = vec4(0.); float ws = 0.;
  for (int i = -rad; i <= rad; i++) {
    float w = exp(-float(i * i) / (2. * sigma * sigma));
    acc += texelFetch(t, clamp(p + dir * i, ivec2(0), sz - 1), 0) * w; ws += w;
  }
  o = acc / ws;
}`,
  // per tile: coverage (r) and pupil/ring detail (g)
  tile: HEAD + `
uniform sampler2D src, b1, bR; uniform int cell; uniform bool useDetail; uniform float dgain, dcontrast;
void main(){
  int c = int(gl_FragCoord.x), r = int(gl_FragCoord.y);
  int W = int(S.x), H = int(S.y);
  int x0 = ${OX} + c * cell - cell, y0 = ${OY} + r * cell;
  int xa = max(x0, 0), xb = min(x0 + cell, W), ya = max(y0, 0), yb = min(y0 + cell, H);
  if (xa >= xb || ya >= yb) { o = vec4(0.); return; }
  float s = 0., n = 0., dmax = 0., dsum = 0.;
  for (int y = ya; y < yb; y++) for (int x = xa; x < xb; x++) {
    ivec2 g = ivec2(x, H - 1 - y);
    float M = texelFetch(src, g, 0).g;
    s += M; n += 1.;
    if (useDetail) {
      vec2 uv = (vec2(g) + 0.5) / S;
      float d = M > 0.5 ? clamp(-(texture(b1, uv).r - texture(bR, uv).r) / dcontrast, 0., 1.) : 0.;
      dmax = max(dmax, d); dsum += d;
    }
  }
  o = vec4(s / n, useDetail ? mix(dsum / n, dmax, 0.8) * dgain : 0., n, 0.);
}`,
  // per tile: mean source colour
  tilec: HEAD + `
uniform sampler2D col; uniform int cell;
void main(){
  int c = int(gl_FragCoord.x), r = int(gl_FragCoord.y);
  int W = int(S.x), H = int(S.y);
  int x0 = ${OX} + c * cell - cell, y0 = ${OY} + r * cell;
  int xa = max(x0, 0), xb = min(x0 + cell, W), ya = max(y0, 0), yb = min(y0 + cell, H);
  if (xa >= xb || ya >= yb) { o = vec4(0.); return; }
  vec3 s = vec3(0.); float n = 0.;
  for (int y = ya; y < yb; y++) for (int x = xa; x < xb; x++) { s += texelFetch(col, ivec2(x, H - 1 - y), 0).rgb; n += 1.; }
  o = vec4(s / n, 1.);
}`,
  // mask layers: A = (hue * Tm, Tm) for the halo, B = (core source, Dt)
  mask: HEAD + `
uniform sampler2D tiles, lb6, col; uniform int cell, gw, gh, which; uniform bool original;
uniform vec3 avg; uniform vec2 thr, cen; uniform float r2;
void main(){
  ivec2 P = PX();
  int c = int(floor(float(P.x - ${OX} + cell) / float(cell))), r = int(floor(float(P.y - ${OY}) / float(cell)));
  float Tm = 0., Dt = 0.;
  if (c >= 0 && r >= 0 && c < gw && r < gh) {
    vec4 t = texelFetch(tiles, ivec2(c, r), 0);
    if (t.r >= 0.45) { Tm = 1.; Dt = t.g > 0. ? min(1., t.g) : 0.; }
  }
  if (which == 0) {
    vec3 hue = vec3(1.);
    if (original) {
      vec3 C = texelFetch(col, ivec2(gl_FragCoord.xy), 0).rgb; float m = max(C.r, max(C.g, C.b));
      hue = m > 0.05 ? C / m : avg;
    }
    o = vec4(hue * Tm, Tm);
  } else {
    float hv = pow(clamp((texture(lb6, UV()).r - thr.x) / (1. - thr.x), 0., 1.), 1.2);
    vec2 d = vec2(P) - cen;
    hv *= exp(-dot(d, d) / r2);
    o = vec4(Tm * hv * (1. - 0.85 * Dt), Dt, 0., 1.);
  }
}`,
  // per glyph cell: coverage (r), Dt at centre (g), raw core at centre (b); a = -1 for cells off-canvas
  gcell: HEAD + `
uniform sampler2D src, tiles, core; uniform int cell, gw, gh, GC; uniform float GCW;
void main(){
  int c = int(gl_FragCoord.x), r = int(gl_FragCoord.y);
  int W = int(S.x), H = int(S.y), cw = int(floor(GCW));
  int y0 = ${OY} + r * GC, x0 = int(floor(float(${OX}) - float(GC) + float(c) * GCW));
  if (y0 + GC > H || x0 < 0 || float(x0) + GCW > float(W)) { o = vec4(0., 0., 0., -1.); return; }
  float s = 0., n = 0.;
  for (int y = y0; y < y0 + GC; y++) for (int x = x0; x < x0 + cw; x++) { s += texelFetch(src, ivec2(x, H - 1 - y), 0).g; n += 1.; }
  ivec2 ctr = ivec2(x0 + cw / 2, y0 + GC / 2);
  int tc = int(floor(float(ctr.x - ${OX} + cell) / float(cell))), tr = int(floor(float(ctr.y - ${OY}) / float(cell)));
  float Dt = 0.;
  if (tc >= 0 && tr >= 0 && tc < gw && tr < gh) { vec4 t = texelFetch(tiles, ivec2(tc, tr), 0); if (t.r >= 0.45 && t.g > 0.) Dt = min(1., t.g); }
  o = vec4(s / n, Dt, texture(core, uvAt(vec2(ctr) + 0.5)).r, 1.);
}`,
  // glyph layer from the atlas (premultiplied)
  text: HEAD + `
uniform sampler2D atlas, ga, gb; uniform int GC, AW, gcw, ggh; uniform float GCW;
int gx0(int c){ return int(floor(float(${OX}) - float(GC) + float(c) * GCW)); }
void main(){
  ivec2 P = PX();
  int r = (P.y - ${OY}) / GC;
  int c = int(floor((float(P.x - ${OX}) + float(GC)) / GCW));
  if (gx0(c) > P.x) c--; else if (gx0(c + 1) <= P.x) c++;
  if (r < 0 || c < 0 || r >= ggh || c >= gcw) { o = vec4(0.); return; }
  int lx = P.x - gx0(c), ly = P.y - (${OY} + r * GC), cw = int(floor(GCW));
  vec4 A = texelFetch(ga, ivec2(c, r), 0);
  if (A.r < 0.5 / 255. || lx >= cw) { o = vec4(0.); return; }
  int idx = int(A.r * 255. + 0.5) - 1, w = A.b > 0.5 ? 1 : 0;
  float a = texelFetch(atlas, ivec2((idx * 2 + w) * AW + lx + 1, ly), 0).a * A.g;
  o = vec4(texelFetch(gb, ivec2(c, r), 0).rgb * a, a);
}`,
  // everything except the final optics
  comp: HEAD + `
uniform sampler2D tiles, tilecol, tparams, dparams, far, near, core, text, glow;
uniform int cell, gw, gh, bgch; uniform float K, ph, pulse, coreGain;
uniform bool black, original, seams;
uniform vec3 bgTop, bgBot, leak, leakWide, haloFar, haloNear, coreCol, washCol, deep, avg;
uniform vec3 tint0, tint1, tint2, tint3, dot0, dot1, dot2, dot3;
vec3 tintOf(int i){ return i == 0 ? tint0 : i == 1 ? tint1 : i == 2 ? tint2 : tint3; }
vec3 dotOf(int i){ return i == 0 ? dot0 : i == 1 ? dot1 : i == 2 ? dot2 : dot3; }
void main(){
  ivec2 P = PX(); vec2 uv = UV(); float W = S.x, H = S.y;
  vec3 C = vec3(0.);
  if (!black) {
    float k = float(P.y) / H;
    C = mix(bgTop, bgBot, k);
    float d = length(vec2(P) - vec2(W + 10., -20.));
    C += exp(-pow(d / 45., 2.)) * leak + exp(-pow(d / 300., 2.)) * leakWide;
    int gx = clamp(int(floor(float(P.x - ${OX}) / float(cell))), 0, gw - 1), gy = clamp(int(floor(float(P.y - ${OY}) / float(cell))), 0, gh - 1);
    vec4 dp = texelFetch(dparams, ivec2(gx, gy), 0);
    C[bgch] += dp.a;
    int dx = P.x - (${OX} + gx * cell + cell / 2 - 1), dy = P.y - (${OY} + gy * cell + cell / 2 - 1);
    if (dx >= -1 && dx <= 2 && dy >= -1 && dy <= 2) {
      float w = (dx >= 0 && dx <= 1 && dy >= 0 && dy <= 1) ? 0.62 : 0.1;
      C += dotOf(int(dp.r + 0.5)) * dp.g * (0.65 + 0.35 * sin(ph + dp.b)) * 1.9 * w;
    }
  }
  vec4 F = texture(far, uv), N = texture(near, uv);
  float co = texture(core, uv).r * coreGain * pulse;
  if (original) C += F.rgb * 0.28 + N.rgb * 0.45; else C += F.a * haloFar + N.a * haloNear;
  C += co * coreCol * 0.75;
  // tiles
  int c = int(floor(float(P.x - ${OX} + cell) / float(cell))), r = int(floor(float(P.y - ${OY}) / float(cell)));
  if (c >= 0 && r >= 0 && c < gw && r < gh) {
    vec4 t = texelFetch(tiles, ivec2(c, r), 0);
    if (t.r >= 0.45) {
      vec4 tp = texelFetch(tparams, ivec2(c, r), 0);       // alpha, shim phase, shim k, tint
      int x0 = ${OX} + c * cell - cell, y0 = ${OY} + r * cell;
      vec2 ctr = vec2(float(x0) + float(cell) * 0.5, float(y0) + float(cell) * 0.5);
      float l = min(1., texture(core, uvAt(ctr)).r * coreGain * pulse);
      int ti = int(tp.a + 0.5);
      vec3 col;
      if (original) {
        vec3 c3 = texelFetch(tilecol, ivec2(c, r), 0).rgb; float m = max(c3.r, max(c3.g, c3.b));
        float tv = ti == 0 ? 1. : ti == 1 ? 0.82 : ti == 2 ? 0.92 : 1.12;
        float bright = min(1., max(0.28, m * 1.08)) * (0.72 + 0.42 * l) * tv;
        col = m > 0.02 ? clamp(c3 / m * bright, 0., 1.) : avg * bright;
      } else col = tintOf(ti) * (0.5 + 0.55 * l);
      if (t.g > 0.) col = mix(col, deep, min(1., t.g));
      float a = tp.r * (0.88 + 0.12 * sin(tp.b * ph + tp.g));
      vec3 cc = (seams && (float(P.y - y0) < K || float(P.x - x0) < K)) ? clamp(col * 1.35 + 0.06, 0., 1.) : col;
      C = C * (1. - a) + cc * a;
    }
  }
  vec4 T = texelFetch(text, ivec2(gl_FragCoord.xy), 0);
  C = C * (1. - T.a) + T.rgb + texture(glow, uv).rgb * 0.25;
  vec3 w = clamp(co * 0.5 * washCol, 0., 1.);
  C = 1. - (1. - clamp(C, 0., 1.)) * (1. - w);
  o = vec4(C, 1.);
}`,
  // soft focus, vignette, grain, black crush, gamma -> screen
  final: HEAD + `
uniform sampler2D comp, soft; uniform bool black; uniform uint seed;
uvec3 pcg(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
void main(){
  ivec2 P = PX(); float W = S.x, H = S.y;
  vec3 a = texelFetch(comp, ivec2(gl_FragCoord.xy), 0).rgb, b = texture(soft, UV()).rgb;
  float vig = 1. - 0.28 * (pow((float(P.x) - W / 2.) / (W / 2.), 2.) + pow((float(P.y) - H / 2.) / (H / 2.), 2.));
  vec3 c = (0.6 * a + 0.4 * b) * vig;
  uvec3 h = pcg(uvec3(uint(P.x), uint(P.y), seed));
  vec3 n = (vec3(h) / 4294967295. - 0.5) * 0.0208;           // uniform noise, same spread as N(0, 0.006)
  float gk = black ? clamp(max(c.r, max(c.g, c.b)) * 6., 0., 1.) : 1.;
  c += n * gk;
  if (black) c = (c - 0.006) / 0.994;
  o = vec4(pow(clamp(c, 0., 1.), vec3(1.02)), 1.);
}`,
};

// ------------------------------------------------------------------ shared GL context
let G = null;
function gl() {
  if (G) return G;
  const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(16, 16) : Object.assign(document.createElement("canvas"), { width: 16, height: 16 });
  const ctx = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!ctx) throw new Error("WebGL2 not available");
  if (!ctx.getExtension("EXT_color_buffer_float")) throw new Error("float render targets not available");
  ctx.getExtension("EXT_color_buffer_half_float");
  ctx.pixelStorei(ctx.UNPACK_ALIGNMENT, 1);
  const vb = ctx.createBuffer();
  ctx.bindBuffer(ctx.ARRAY_BUFFER, vb);
  ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
  const progs = {};
  const sh = (type, src) => {
    const s = ctx.createShader(type); ctx.shaderSource(s, src); ctx.compileShader(s);
    if (!ctx.getShaderParameter(s, ctx.COMPILE_STATUS)) throw new Error("shader: " + ctx.getShaderInfoLog(s));
    return s;
  };
  const vs = sh(ctx.VERTEX_SHADER, VS);
  for (const [name, src] of Object.entries(FS)) {
    const p = ctx.createProgram();
    ctx.attachShader(p, vs); ctx.attachShader(p, sh(ctx.FRAGMENT_SHADER, src));
    ctx.bindAttribLocation(p, 0, "p");
    ctx.linkProgram(p);
    if (!ctx.getProgramParameter(p, ctx.LINK_STATUS)) throw new Error(`link ${name}: ` + ctx.getProgramInfoLog(p));
    const n = ctx.getProgramParameter(p, ctx.ACTIVE_UNIFORMS), info = {};
    for (let i = 0; i < n; i++) { const u = ctx.getActiveUniform(p, i); info[u.name.replace(/\[0\]$/, "")] = { loc: ctx.getUniformLocation(p, u.name), type: u.type }; }
    progs[name] = { p, u: info };
  }
  ctx.enableVertexAttribArray(0);
  ctx.vertexAttribPointer(0, 2, ctx.FLOAT, false, 0, 0);
  G = { ctx, canvas, progs };
  return G;
}

export function gpuSupported() {
  try { gl(); return true; } catch (e) { console.warn("GPU renderer unavailable:", e.message); return false; }
}

// ------------------------------------------------------------------ renderer
export class GPURenderer {
  constructor(seq, themeName, seed, opts) {
    const { ctx, canvas } = gl();
    this.g = ctx; this.canvas = canvas; this.gpu = true;
    this.seq = seq; this.seed = seed; this.o = opts;
    this.W = seq.W; this.H = seq.H;
    const K = (this.K = opts.k || 1);
    this.cell = Math.max(2, Math.round(opts.cell * K));
    this.th = themeName === "original" ? originalTheme(seq.avg || [1, 1, 1]) : THEMES[themeName];
    this.lay = new Layout(this.W, this.H, this.cell, seed);
    this.GC = Math.round((opts.charSize > 0 ? opts.charSize : Math.max(opts.cell, 12)) * K);
    this.gl_ = this.GC === this.cell ? this.lay : new Layout(this.W, this.H, this.GC, seed + 1);
    this.GCW = this.GC / 2;
    this.targets = new Map(); this.texs = [];
    canvas.width = this.W; canvas.height = this.H;
    this._uploadLayout();
    this._buildAtlas();
    this.srcCache = new Map();
  }
  get count() { return this.seq.count; }
  dispose() {
    const g = this.g;
    for (const t of this.targets.values()) { g.deleteTexture(t.tex); g.deleteFramebuffer(t.fb); }
    for (const t of this.texs) g.deleteTexture(t);
    for (const s of this.srcCache.values()) { g.deleteTexture(s.l); if (s.c) g.deleteTexture(s.c); }
    this.targets.clear(); this.texs = []; this.srcCache.clear();
  }

  // --- textures & targets
  _tex(w, h, internal, format, type, data, linear) {
    const g = this.g, t = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, t);
    g.texImage2D(g.TEXTURE_2D, 0, internal, w, h, 0, format, type, data || null);
    const f = linear ? g.LINEAR : g.NEAREST;
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, f); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, f);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    return t;
  }
  _target(name, w, h, kind = "h") {
    const key = `${name}:${w}x${h}:${kind}`;
    let t = this.targets.get(key);
    if (t) return t;
    const g = this.g;
    const tex = kind === "f" ? this._tex(w, h, g.RGBA32F, g.RGBA, g.FLOAT, null, false)
      : kind === "8" ? this._tex(w, h, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, null, true)
      : this._tex(w, h, g.RGBA16F, g.RGBA, g.HALF_FLOAT, null, true);
    const fb = g.createFramebuffer();
    g.bindFramebuffer(g.FRAMEBUFFER, fb);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0);
    t = { tex, fb, w, h };
    this.targets.set(key, t);
    return t;
  }
  _draw(prog, target, uniforms = {}, textures = {}) {
    const g = this.g, P = G.progs[prog];
    g.bindFramebuffer(g.FRAMEBUFFER, target ? target.fb : null);
    g.viewport(0, 0, target ? target.w : this.W, target ? target.h : this.H);
    g.useProgram(P.p);
    let unit = 0;
    for (const [name, tex] of Object.entries(textures)) {
      const u = P.u[name]; if (!u) continue;
      g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, tex); g.uniform1i(u.loc, unit++);
    }
    const all = { S: [this.W, this.H], ...uniforms };
    for (const [name, v] of Object.entries(all)) {
      const u = P.u[name]; if (!u) continue;
      switch (u.type) {
        case g.FLOAT: g.uniform1f(u.loc, v); break;
        case g.FLOAT_VEC2: g.uniform2fv(u.loc, v); break;
        case g.FLOAT_VEC3: g.uniform3fv(u.loc, v); break;
        case g.FLOAT_VEC4: g.uniform4fv(u.loc, v); break;
        case g.INT: case g.BOOL: g.uniform1i(u.loc, typeof v === "boolean" ? (v ? 1 : 0) : v); break;
        case g.INT_VEC2: g.uniform2iv(u.loc, v); break;
        case g.UNSIGNED_INT: g.uniform1ui(u.loc, v >>> 0); break;
      }
    }
    g.drawArrays(g.TRIANGLES, 0, 3);
  }
  /** gaussian blur of a full-res target; big sigmas run at reduced resolution. Returns a (possibly smaller) target. */
  _blur(name, src, sigma) {
    let cur = src, d = 1, lvl = 0;
    while (sigma / d > 4 && cur.w > 16 && cur.h > 16) {
      const nx = this._target(`${name}_d${++lvl}`, Math.ceil(cur.w / 2), Math.ceil(cur.h / 2));
      this._draw("down", nx, {}, { t: cur.tex });
      cur = nx; d *= 2;
    }
    const s = Math.max(0.3, sigma / d), rad = Math.max(1, Math.ceil(s * 3));
    const h = this._target(`${name}_h`, cur.w, cur.h), v = this._target(`${name}_v`, cur.w, cur.h);
    this._draw("blur", h, { dir: [1, 0], sigma: s, rad }, { t: cur.tex });
    this._draw("blur", v, { dir: [0, 1], sigma: s, rad }, { t: h.tex });
    return v;
  }

  // --- one-time uploads
  _uploadLayout() {
    const g = this.g, L = this.lay, gw = L.gw, gh = L.gh;
    const tp = new Float32Array(gw * gh * 4), dp = new Float32Array(gw * gh * 4);
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
      const q = (r * gw + c) * 4;
      tp[q] = L.alpha[r][c]; tp[q + 1] = L.shim_ph[r][c]; tp[q + 2] = L.shim_k[r][c]; tp[q + 3] = L.tint[r][c];
      dp[q] = L.dot_col[r][c]; dp[q + 1] = L.dot_amp[r][c]; dp[q + 2] = L.dot_ph[r][c]; dp[q + 3] = L.bgvar[r][c];
    }
    this.tparams = this._tex(gw, gh, g.RGBA32F, g.RGBA, g.FLOAT, tp, false);
    this.dparams = this._tex(gw, gh, g.RGBA32F, g.RGBA, g.FLOAT, dp, false);
    this.texs.push(this.tparams, this.dparams);
    const GL = this.gl_;
    this.gA = this._tex(GL.cw, GL.gh, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, null, false);
    this.gB = this._tex(GL.cw, GL.gh, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, null, false);
    this.texs.push(this.gA, this.gB);
    this.gInfoA = new Uint8Array(GL.cw * GL.gh * 4); this.gInfoB = new Uint8Array(GL.cw * GL.gh * 4);
  }
  _buildAtlas() {
    const GC = this.GC, AW = Math.ceil(this.GCW) + 3, n = UNIQUE.length * 2;
    const cv = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(AW * n, GC) : Object.assign(document.createElement("canvas"), { width: AW * n, height: GC });
    const x = cv.getContext("2d");
    x.clearRect(0, 0, cv.width, cv.height);
    x.fillStyle = "#fff"; x.textBaseline = "top";
    const fs = Math.round((18 * GC) / 22);
    UNIQUE.forEach((ch, i) => {
      for (const w of [0, 1]) {
        x.font = `${w ? 400 : 300} ${fs}px JBM`;
        x.save(); x.beginPath(); x.rect((i * 2 + w) * AW, 0, AW, GC); x.clip();
        x.fillText(ch, (i * 2 + w) * AW + 1 + 0.5, GC * 0.09);
        x.restore();
      }
    });
    const g = this.g;
    this.atlas = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, this.atlas);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, cv);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
    this.texs.push(this.atlas);
    this.AW = AW;
  }
  _source(idx) {
    let s = this.srcCache.get(idx);
    if (s) return s;
    if (this.srcCache.size > 6) { const [k0, old] = this.srcCache.entries().next().value; this.g.deleteTexture(old.l); if (old.c) this.g.deleteTexture(old.c); this.srcCache.delete(k0); }
    const g = this.g, f = this.seq.frames[idx];
    s = { l: this._tex(f.w, f.h, g.R8, g.RED, g.UNSIGNED_BYTE, f.lum, true) };
    if (this.seq.original && f.rgb) s.c = this._tex(f.cw, f.ch, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(f.rgb.buffer, f.rgb.byteOffset, f.rgb.length), true);
    this.srcCache.set(idx, s);
    return s;
  }

  // --- one frame
  frame(i) {
    const g = this.g, seq = this.seq, o = this.o, th = this.th, K = this.K, W = this.W, H = this.H;
    const N = this.count, t = i / N, ph = 2 * Math.PI * t, pulse = 1 + 0.06 * Math.sin(2 * ph);
    const n = seq.frames.length, kf = Math.floor(i / seq.interp), f = (i % seq.interp) / seq.interp;
    const A = this._source(kf % n), B = this._source((kf + 1) % n);
    const place = [seq.ox, seq.oy, seq.dw, seq.dh];
    const original = !!(th.source && seq.original);
    const L = this.lay, gw = L.gw, gh = L.gh, cell = this.cell;

    const src = this._target("src", W, H);
    this._draw("src", src, { f, place, thr: o.threshold }, { la: A.l, lb: B.l });
    let col = null;
    if (original) { col = this._target("col", W, H, "8"); this._draw("srcc", col, { f, place }, { ca: A.c, cb: B.c }); }
    const lb6 = this._blur("lb6", src, 6 * K);
    const useDetail = o.detail > 0;
    const b1 = useDetail ? this._blur("b1", src, 1 * K) : src, bR = useDetail ? this._blur("bR", src, o.detailRadius * K) : src;

    // tiles: coverage + detail, then read back for the heat centroid
    const tiles = this._target("tiles", gw, gh, "f");
    this._draw("tile", tiles, { cell, useDetail, dgain: o.detail, dcontrast: o.detailContrast }, { src: src.tex, b1: b1.tex, bR: bR.tex });
    const tb = new Float32Array(gw * gh * 4);
    g.readPixels(0, 0, gw, gh, g.RGBA, g.FLOAT, tb);
    let sm = 0, sx = 0, sy = 0;
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
      const q = (r * gw + c) * 4, m = tb[q] * tb[q + 2];
      if (m <= 0) continue;
      sm += m; sx += m * (OX + c * cell - cell + cell / 2); sy += m * (OY + r * cell + cell / 2);
    }
    const cen = sm ? [sx / sm, sy / sm] : [W / 2, H / 2];
    let tilecol = tiles;
    if (original) { tilecol = this._target("tilecol", gw, gh, "f"); this._draw("tilec", tilecol, { cell }, { col: col.tex }); }

    // mask layers -> halo + core
    const mA = this._target("mA", W, H), mB = this._target("mB", W, H);
    const mu = { cell, gw, gh, original, avg: th.avg || [1, 1, 1], thr: o.threshold, cen, r2: (o.coreRadius * K) ** 2 };
    const mt = { tiles: tiles.tex, lb6: lb6.tex, col: col ? col.tex : src.tex };
    this._draw("mask", mA, { ...mu, which: 0 }, mt);
    this._draw("mask", mB, { ...mu, which: 1 }, mt);
    const far = this._blur("far", mA, 45 * K), near = this._blur("near", mA, 16 * K), core = this._blur("core", mB, 15 * K);

    // glyph decisions (CPU, tiny) from per-cell stats
    const GL = this.gl_, gcw = GL.cw, ggh = GL.gh;
    const gc = this._target("gcell", gcw, ggh, "f");
    this._draw("gcell", gc, { cell, gw, gh, GC: this.GC, GCW: this.GCW }, { src: src.tex, tiles: tiles.tex, core: core.tex });
    const gs = new Float32Array(gcw * ggh * 4);
    g.readPixels(0, 0, gcw, ggh, g.RGBA, g.FLOAT, gs);
    this._glyphs(gs, gcw, ggh, t, pulse);
    g.bindTexture(g.TEXTURE_2D, this.gA);
    g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, gcw, ggh, g.RGBA, g.UNSIGNED_BYTE, this.gInfoA);
    g.bindTexture(g.TEXTURE_2D, this.gB);
    g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, gcw, ggh, g.RGBA, g.UNSIGNED_BYTE, this.gInfoB);
    const text = this._target("text", W, H);
    this._draw("text", text, { GC: this.GC, GCW: this.GCW, AW: this.AW, gcw, ggh }, { atlas: this.atlas, ga: this.gA, gb: this.gB });
    const glow = this._blur("glow", text, 2.5 * K);

    // composite + optics
    const comp = this._target("comp", W, H);
    const T = th.tints, D = th.dots;
    this._draw("comp", comp, {
      cell, gw, gh, bgch: th.bg_var_ch || 0, K, ph, pulse, coreGain: o.coreGain,
      black: !!o.black, original, seams: cell >= 6 * K,
      bgTop: th.bg_top, bgBot: th.bg_bot, leak: th.leak, leakWide: th.leak_wide,
      haloFar: th.halo_far, haloNear: th.halo_near, coreCol: th.core, washCol: th.wash,
      deep: th.deep || th.tints[1].map((v) => v * 0.35), avg: th.avg || [1, 1, 1],
      tint0: T[0], tint1: T[1], tint2: T[2], tint3: T[3], dot0: D[0], dot1: D[1], dot2: D[2], dot3: D[3],
    }, { tiles: tiles.tex, tilecol: tilecol.tex, tparams: this.tparams, dparams: this.dparams, far: far.tex, near: near.tex, core: core.tex, text: text.tex, glow: glow.tex });
    const soft = this._blur("soft", comp, 1.6 * K);
    this._draw("final", null, { black: !!o.black, seed: (this.seed * 1000 + i) * 2654435761 }, { comp: comp.tex, soft: soft.tex });
    return this.canvas;
  }

  /** Same rules as the CPU renderer: which glyph, colour and alpha each character cell gets. */
  _glyphs(gs, gcw, ggh, t, pulse) {
    const GL = this.gl_, th = this.th, Gc = th.glyphs, A = this.gInfoA, B = this.gInfoB, K = this.K;
    A.fill(0);
    const dc = Math.ceil((18 * K) / this.GCW), dr = Math.ceil((18 * K) / this.GC);
    const at = (c, r) => (r * gcw + c) * 4;
    for (let r = 0; r < ggh; r++) for (let c = 0; c < gcw; c++) {
      const q = at(c, r);
      if (gs[q + 3] < 0) continue;
      const cov = gs[q];
      const inside = cov > 0.4 && GL.on[r][c];
      let stray = false;
      if (!inside && cov < 0.4 && GL.stray[r][c] < 0.045) {
        let mx = 0;
        for (let rr = Math.max(0, r - dr); rr <= Math.min(ggh - 1, r + dr) && mx <= 0.3; rr++)
          for (let cc = Math.max(0, c - dc); cc <= Math.min(gcw - 1, c + dc); cc++) { const v = gs[at(cc, rr)]; if (v > mx) mx = v; }
        stray = mx > 0.3;
      }
      if (!(inside || stray) || !GL.visible(r, c, t)) continue;
      const ch = GL.glyph(r, c, t), gc = GL.gcol[r][c];
      let a = GL.galpha[r][c], col = Gc[gc];
      const Dt = gs[q + 1], core = Math.min(1, gs[q + 2] * this.o.coreGain * pulse);
      if (stray) { col = GL.stray[r][c] < 0.06 ? Gc[1] : Gc[0]; a *= 0.55; }
      else if (Dt > 0.5) col = gc === 1 || gc === 3 ? Gc[1] : Gc[0].map((v) => v * 0.8);
      else if (core > 0.85 && (gc === 0 || gc === 3)) col = th.hot_glyph;
      A[q] = CHAR_INDEX[ch] + 1; A[q + 1] = Math.round(a * 255); A[q + 2] = gc === 3 ? 255 : 0;
      B[q] = Math.round(col[0] * 255); B[q + 1] = Math.round(col[1] * 255); B[q + 2] = Math.round(col[2] * 255); B[q + 3] = 255;
    }
  }
}
