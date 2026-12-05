"""glyphfauna — glowing pixel-glyph creatures, rendered entirely in code.

Two kinds of subject:
  * "outline"  – a hand-traced polygon animated procedurally (subjects/shark.json)
  * "sequence" – any GIF/video: each frame's bright area becomes the shape (subjects/heart.json)

Usage:
    python render.py subjects/shark.json
    python render.py subjects/heart.json --theme ocean     # override colour theme
    python render.py subjects/heart.json --still
Outputs out/<name>[_<theme>].mp4 / .gif / _still.png
"""
import argparse, json, math, os, shutil, subprocess, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageSequence
from scipy.ndimage import gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
FONT_PATH = os.path.join(HERE, "assets/fonts/JetBrainsMono-Light.ttf")
FONT_BOLD = os.path.join(HERE, "assets/fonts/JetBrainsMono-Regular.ttf")

CELL = 22            # tile size in px (measured from the shark reference)
GRID_OX, GRID_OY = 12, 0
CHAR_W = 11          # monospace advance -> 2 glyphs per tile
GLYPHS = "0889SX8X0S9631@%4d"

A = np.array
THEMES = {
    # deep-sea blue: the original shark look
    "ocean": dict(
        bg_top=A([0.0, 0.028, 0.120]), bg_bot=A([0.0, 0.006, 0.030]), bg_var_ch=2,
        leak=A([0.05, 0.35, 0.9]), leak_wide=A([0.0, 0.04, 0.12]),
        halo_far=A([0.00, 0.26, 0.34]) * 0.85, halo_near=A([0.10, 0.42, 0.50]) * 0.75,
        tail_glow=A([0.04, 0.24, 0.80]) * 0.85, core=A([0.75, 0.92, 1.0]), wash=A([0.92, 0.97, 1.0]),
        tints=A([[0.56, 0.70, 0.78], [0.18, 0.40, 0.90], [0.58, 0.40, 0.48], [0.86, 0.91, 0.96]]),
        dots=A([[0.06, 0.20, 0.10], [0.20, 0.05, 0.04], [0.05, 0.12, 0.32], [0.14, 0.16, 0.20]]),
        glyphs=A([[0.78, 0.84, 0.88], [0.93, 0.40, 0.26], [0.30, 0.48, 0.78], [1.0, 1.0, 1.0]]),
        hot_glyph=A([0.52, 0.62, 0.72])),
    # neon rose: for the heart — magenta glow, dusty-pink tiles, cyan accent glyphs
    "rose": dict(
        bg_top=A([0.035, 0.0, 0.030]), bg_bot=A([0.010, 0.0, 0.010]), bg_var_ch=0,
        leak=A([0.55, 0.05, 0.40]), leak_wide=A([0.06, 0.0, 0.05]),
        halo_far=A([0.34, 0.02, 0.24]) * 0.85, halo_near=A([0.60, 0.10, 0.42]) * 0.75,
        tail_glow=A([0.70, 0.05, 0.45]) * 0.85, core=A([1.0, 0.80, 0.95]), wash=A([1.0, 0.92, 0.98]),
        tints=A([[0.80, 0.56, 0.72], [0.90, 0.18, 0.62], [0.58, 0.44, 0.78], [0.96, 0.86, 0.93]]),
        dots=A([[0.22, 0.03, 0.15], [0.10, 0.03, 0.22], [0.03, 0.15, 0.17], [0.16, 0.12, 0.15]]),
        glyphs=A([[0.92, 0.82, 0.88], [0.40, 0.88, 0.95], [0.78, 0.26, 0.62], [1.0, 1.0, 1.0]]),
        hot_glyph=A([0.72, 0.50, 0.64])),
    # ember: warm orange/amber fire, blue accent glyphs
    "ember": dict(
        bg_top=A([0.030, 0.010, 0.004]), bg_bot=A([0.010, 0.003, 0.002]), bg_var_ch=0,
        leak=A([0.60, 0.22, 0.04]), leak_wide=A([0.06, 0.02, 0.0]),
        halo_far=A([0.34, 0.10, 0.01]) * 0.85, halo_near=A([0.62, 0.26, 0.04]) * 0.75,
        tail_glow=A([0.80, 0.25, 0.03]) * 0.85, core=A([1.0, 0.90, 0.72]), wash=A([1.0, 0.95, 0.85]),
        tints=A([[0.82, 0.62, 0.46], [0.95, 0.42, 0.08], [0.70, 0.36, 0.30], [0.97, 0.90, 0.80]]),
        dots=A([[0.22, 0.08, 0.02], [0.18, 0.03, 0.02], [0.04, 0.10, 0.20], [0.15, 0.13, 0.11]]),
        glyphs=A([[0.92, 0.86, 0.78], [0.40, 0.70, 0.98], [0.88, 0.40, 0.14], [1.0, 1.0, 1.0]]),
        hot_glyph=A([0.70, 0.56, 0.44])),
    # violet: purple-magenta glow (cat eyes), acid-green accent glyphs
    "violet": dict(
        bg_top=A([0.026, 0.0, 0.036]), bg_bot=A([0.008, 0.0, 0.012]), bg_var_ch=2,
        leak=A([0.40, 0.08, 0.60]), leak_wide=A([0.04, 0.0, 0.06]),
        halo_far=A([0.26, 0.03, 0.36]) * 0.85, halo_near=A([0.52, 0.14, 0.66]) * 0.75,
        tail_glow=A([0.50, 0.10, 0.80]) * 0.85, core=A([0.98, 0.84, 1.0]), wash=A([1.0, 0.92, 1.0]),
        tints=A([[0.80, 0.58, 0.86], [0.72, 0.22, 0.88], [0.52, 0.46, 0.88], [0.96, 0.88, 0.99]]),
        dots=A([[0.16, 0.03, 0.22], [0.05, 0.18, 0.10], [0.08, 0.05, 0.24], [0.14, 0.11, 0.17]]),
        glyphs=A([[0.92, 0.85, 0.96], [0.62, 0.98, 0.62], [0.66, 0.32, 0.90], [1.0, 1.0, 1.0]]),
        hot_glyph=A([0.66, 0.50, 0.76]), deep=A([0.30, 0.06, 0.42])),
    # aurora: green/teal northern lights, violet accent glyphs
    "aurora": dict(
        bg_top=A([0.0, 0.028, 0.030]), bg_bot=A([0.0, 0.008, 0.012]), bg_var_ch=1,
        leak=A([0.10, 0.70, 0.45]), leak_wide=A([0.0, 0.08, 0.06]),
        halo_far=A([0.02, 0.32, 0.20]) * 0.85, halo_near=A([0.10, 0.58, 0.40]) * 0.75,
        tail_glow=A([0.05, 0.70, 0.45]) * 0.85, core=A([0.82, 1.0, 0.90]), wash=A([0.92, 1.0, 0.95]),
        tints=A([[0.54, 0.80, 0.70], [0.10, 0.85, 0.55], [0.50, 0.44, 0.78], [0.86, 0.97, 0.92]]),
        dots=A([[0.04, 0.22, 0.12], [0.14, 0.05, 0.20], [0.03, 0.14, 0.20], [0.12, 0.16, 0.14]]),
        glyphs=A([[0.82, 0.92, 0.86], [0.78, 0.50, 0.98], [0.20, 0.72, 0.55], [1.0, 1.0, 1.0]]),
        hot_glyph=A([0.52, 0.70, 0.60])),
}


# ---------------------------------------------------------------- outline subjects
def chaikin(pts, it=2):
    for _ in range(it):
        out = []
        n = len(pts)
        for i in range(n):
            p, q = pts[i], pts[(i + 1) % n]
            out += [0.75 * p + 0.25 * q, 0.25 * p + 0.75 * q]
        pts = np.array(out)
    return pts


def raster(pts, W, H, ss=2):
    img = Image.new("L", (W * ss, H * ss), 0)
    ImageDraw.Draw(img).polygon([tuple(p * ss) for p in pts], fill=255)
    return np.asarray(img.resize((W, H), Image.BOX), np.float32) / 255.0


class OutlineSubject:
    def __init__(self, subj, frames):
        self.subj, self.frames = subj, frames
        self.W, self.H = subj.get("output", subj["canvas"])
        # outline is traced on "canvas"; shift it to sit centred on the "output" frame
        cw, ch = subj["canvas"]
        self.shift = np.array([(self.W - cw) / 2, (self.H - ch) / 2]) + np.array(subj.get("nudge", [0, 0]))

    def shape(self, i):
        subj, t = self.subj, i / self.frames
        P = np.array(subj["outline"], float)
        Ah, B = np.array(subj["head"], float), np.array(subj["tail"], float)
        ax = B - Ah
        L = np.linalg.norm(ax)
        u = ax / L
        n = np.array([-u[1], u[0]])
        s = ((P - Ah) @ u) / L
        ts = subj.get("tail_start", 0.45)
        w = np.clip((s - ts) / (1 - ts), 0, 1) ** 1.6
        ph = 2 * math.pi * t
        disp = subj.get("tail_amp", 28) * w * np.sin(ph - 2.6 * s)
        disp += 4 * np.sin(ph + 1.2) * (1 - w)
        P = P + disp[:, None] * n
        for a, b, amp, phase in subj.get("fins", []):
            idx = np.arange(a, b + 1)
            k = np.sin(np.linspace(0, math.pi, len(idx)))
            P[idx, 1] += amp * k * math.sin(ph * 2 + phase)
        P += np.array([5 * math.sin(ph), 4 * math.sin(ph + 1.3)])
        P += self.shift
        Ah = Ah + self.shift

        W, H = self.W, self.H
        M = raster(P, W, H)
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        s_map = ((xx - Ah[0]) * u[0] + (yy - Ah[1]) * u[1]) / L
        c = np.array(subj["core"], float) + (P.mean(0) - np.array(subj["outline"], float).mean(0))  # includes shift
        dcore = np.sqrt((xx - c[0]) ** 2 + (yy - c[1]) ** 2)
        heat = np.exp(-(dcore / 125) ** 2)
        return M, heat, s_map, None



# ---------------------------------------------------------------- source loading
VIDEO_EXT = (".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v")


def _lum(img):
    a = np.asarray(img.convert("RGB"), np.float32) / 255.0
    return a.max(2) * 0.6 + a.mean(2) * 0.4


def load_frames(path, max_frames=120, fps=None):
    """Return (list of luminance frames, frame duration in ms) for a GIF/WebP/APNG or video."""
    if path.lower().endswith(VIDEO_EXT):
        tmp = tempfile.mkdtemp()
        if fps is None:
            fps = 20
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-vf",
                        f"fps={fps},scale='min(720,iw)':-2", "-frames:v", str(max_frames),
                        f"{tmp}/f%04d.png"], check=True)
        files = sorted(os.listdir(tmp))
        lum = [_lum(Image.open(os.path.join(tmp, f))) for f in files]
        shutil.rmtree(tmp)
        return lum, 1000.0 / fps
    src = Image.open(path)
    lum = [_lum(f) for f in ImageSequence.Iterator(src)][:max_frames]
    return lum, src.info.get("duration", 90) or 90


def measure_subject(lum, thresh):
    """Centre and size of the bright subject across all frames (in source pixels)."""
    acc = np.zeros_like(lum[0])
    for L in lum:
        acc = np.maximum(acc, L)
    ys, xs = np.nonzero(acc > thresh)
    if len(xs) == 0:
        h, w = acc.shape
        return w / 2, h / 2, w / 2, h / 2
    x0, x1 = np.percentile(xs, [1, 99])
    y0, y1 = np.percentile(ys, [1, 99])
    return float((x0 + x1) / 2), float((y0 + y1) / 2), float(max(8, x1 - x0)), float(max(8, y1 - y0))

# ---------------------------------------------------------------- sequence subjects (GIF / video)
DEFAULT_CANVAS = [1280, 720]   # 16:9, what we post on X


class SequenceSubject:
    """Each source frame -> mask (where it's bright) + heat (how bright). Frames are
    cross-faded `interp`x so the tiles change more smoothly than the source frame rate."""

    def __init__(self, subj, base_dir):
        self.subj = subj
        self.W, self.H = subj.setdefault("canvas", DEFAULT_CANVAS)
        lum, dur = load_frames(os.path.join(base_dir, subj["source"]),
                               subj.get("max_frames", 120), subj.get("source_fps"))
        self.src = lum
        self.src_dur = dur
        self.interp = subj.get("interp", 2)
        self.frames = len(lum) * self.interp
        sw, sh = lum[0].shape[1], lum[0].shape[0]
        lo, hi = subj.get("threshold", [0.30, 0.52])
        if "source_center" not in subj or "scale" not in subj:
            cx, cy, bw, bh = measure_subject(lum, lo)
            subj.setdefault("source_center", [cx, cy])
            fill = subj.get("fill", 0.55)   # subject width as fraction of canvas width
            subj.setdefault("scale", round(min(self.W * fill / bw, self.H * 0.8 / bh), 3))
        subj.setdefault("center", [0.5, 0.48])
        sc = subj["scale"]
        cx, cy = subj["source_center"]
        self.size = (max(1, int(sw * sc)), max(1, int(sh * sc)))
        self.off = (int(self.W * subj["center"][0] - cx * sc), int(self.H * subj["center"][1] - cy * sc))
        self.lo, self.hi = subj.get("threshold", [0.30, 0.52])

    def _place(self, L):
        im = Image.fromarray((L * 255).astype(np.uint8)).resize(self.size, Image.BICUBIC)
        can = Image.new("L", (self.W, self.H), 0)
        can.paste(im, self.off)
        return np.asarray(can, np.float32) / 255.0

    def shape(self, i):
        n = len(self.src)
        k, fr = divmod(i, self.interp)
        f = fr / self.interp
        L = self.src[k % n] * (1 - f) + self.src[(k + 1) % n] * f
        L = self._place(L)
        M = np.clip((L - self.lo) / (self.hi - self.lo), 0, 1)
        heat = np.clip((gaussian_filter(L, 6) - self.lo) / (1 - self.lo), 0, 1) ** 1.2
        # keep the white cloud in the middle: fade heat with distance from the shape's centre
        if M.sum() > 0:
            yy, xx = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
            cy, cx = (M * yy).sum() / M.sum(), (M * xx).sum() / M.sum()
            r = self.subj.get("core_radius", 130)
            heat = heat * np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / r ** 2))
        s_map = np.zeros_like(M)
        detail = None
        if self.subj.get("detail", 0) > 0:
            # thin dark lines inside the bright shape (pupils, rings): local high-pass, darks only
            hp = gaussian_filter(L, 1.0) - gaussian_filter(L, self.subj.get("detail_radius", 9))
            detail = np.clip(-hp / self.subj.get("detail_contrast", 0.12), 0, 1) * (M > 0.5)
        return M, heat, s_map, detail


# ---------------------------------------------------------------- layout
class Layout:
    """Per-tile and per-glyph random attributes, fixed for the whole loop."""

    def __init__(self, W, H, rng):
        self.gw = (W - GRID_OX) // CELL + 2
        self.gh = (H - GRID_OY) // CELL + 2
        gh, gw = self.gh, self.gw
        self.alpha = rng.uniform(0.62, 0.92, (gh, gw))
        self.shim_ph = rng.uniform(0, 2 * math.pi, (gh, gw))
        self.shim_k = rng.integers(1, 4, (gh, gw))
        self.tint = rng.choice(4, (gh, gw), p=[0.82, 0.06, 0.06, 0.06])
        self.dot_col = rng.choice(4, (gh, gw), p=[0.45, 0.2, 0.25, 0.1])
        self.dot_amp = rng.uniform(0.3, 1.0, (gh, gw))
        self.dot_ph = rng.uniform(0, 2 * math.pi, (gh, gw))
        self.bgvar = rng.normal(0, 0.006, (gh, gw))
        cw = gw * 2
        self.cw = cw
        on = np.zeros((gh, cw), bool)
        for r in range(gh):
            c = rng.integers(0, 3)
            while c < cw:
                run = rng.integers(2, 10)
                on[r, c:c + run] = True
                c += run + rng.integers(1, 4)
        self.on = on
        self.base = rng.integers(0, len(GLYPHS), (gh, cw))
        self.nchg = rng.choice([0, 0, 1, 2, 3, 4], (gh, cw))
        self.chg_ph = rng.uniform(0, 1, (gh, cw))
        self.seq = rng.integers(0, len(GLYPHS), (gh, cw, 4))
        self.gcol = rng.choice(4, (gh, cw), p=[0.76, 0.08, 0.07, 0.09])
        self.galpha = rng.uniform(0.70, 1.0, (gh, cw))
        self.stray = rng.uniform(0, 1, (gh, cw))
        self.vis_k = rng.choice([0, 0, 0, 1, 2], (gh, cw))
        self.vis_ph = rng.uniform(0, 1, (gh, cw))

    def glyph(self, r, c, t):
        n = self.nchg[r, c]
        if n == 0:
            return GLYPHS[self.base[r, c]]
        i = int(math.floor(n * t + self.chg_ph[r, c] * n)) % n
        return GLYPHS[self.seq[r, c, i]]

    def visible(self, r, c, t):
        k = self.vis_k[r, c]
        if k == 0:
            return True
        return math.sin(2 * math.pi * (k * t + self.vis_ph[r, c])) > -0.55


# ---------------------------------------------------------------- compositor
def compose(M_sharp, heat, s, th, lay, t, fonts, W, H, frame_seed, core_gain=1.6,
            detail=None, detail_gain=0.0, black=False):
    rng = np.random.default_rng(frame_seed)
    ph = 2 * math.pi * t
    Ms = gaussian_filter(M_sharp, 2.0)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    # --- background ("black" = true #000000, nothing but the subject and its glow)
    if black:
        img = np.zeros((H, W, 3), np.float32)
    else:
        k = (yy / H)[..., None]
        img = (th["bg_top"] * (1 - k) + th["bg_bot"] * k).astype(np.float32)
    d = np.sqrt((xx - (W + 10)) ** 2 + (yy + 20) ** 2)
    if not black:
        img += np.exp(-(d / 45) ** 2)[..., None] * th["leak"]
        img += np.exp(-(d / 300) ** 2)[..., None] * th["leak_wide"]
        gy = ((yy - GRID_OY) // CELL).astype(int).clip(0, lay.gh - 1)
        gx = ((xx - GRID_OX) // CELL).astype(int).clip(0, lay.gw - 1)
        img[..., th["bg_var_ch"]] += lay.bgvar[gy, gx]
    dots = np.zeros_like(img)
    for r in range(lay.gh):
        for c in range(lay.gw):
            x0 = GRID_OX + c * CELL + CELL // 2 - 1
            y0 = GRID_OY + r * CELL + CELL // 2 - 1
            if not black and 0 <= x0 < W - 2 and 0 <= y0 < H - 2:
                a = lay.dot_amp[r, c] * (0.65 + 0.35 * math.sin(ph + lay.dot_ph[r, c]))
                dots[y0:y0 + 2, x0:x0 + 2] = th["dots"][lay.dot_col[r, c]] * a * 1.9
    img += gaussian_filter(dots, (0.6, 0.6, 0))

    pulse = 1 + 0.06 * math.sin(2 * ph)

    # --- tile mask: which grid cells belong to the body (this IS the outline: stepped, not rounded)
    cells = []
    Tm = np.zeros((H, W), np.float32)
    for r in range(lay.gh):
        y0 = GRID_OY + r * CELL
        if y0 >= H:
            continue
        for c in range(lay.gw):
            x0 = GRID_OX + c * CELL - CELL
            if x0 >= W or x0 + CELL <= 0:
                continue
            ys, xs = slice(max(y0, 0), min(y0 + CELL, H)), slice(max(x0, 0), min(x0 + CELL, W))
            cov = M_sharp[ys, xs].mean()
            if cov < 0.45:
                continue
            Tm[ys, xs] = 1.0
            dv = 0.0
            if detail is not None:
                dv = float(np.percentile(detail[ys, xs], 95)) * detail_gain
            cells.append((r, c, y0, x0, ys, xs, cov, dv))
    Dt = np.zeros((H, W), np.float32)
    for r, c, y0, x0, ys, xs, cov, dv in cells:
        if dv > 0:
            Dt[ys, xs] = min(1.0, dv)

    # --- soft core cloud + halo, both derived from the stepped tile mask
    core = gaussian_filter(Tm * heat * (1 - 0.85 * Dt), 15) * core_gain * pulse
    tailw = np.clip((s - 0.45) / 0.4, 0, 1)
    img += gaussian_filter(Tm, 45)[..., None] * th["halo_far"]
    img += gaussian_filter(Tm, 16)[..., None] * th["halo_near"]
    if tailw.any():
        img += gaussian_filter(Tm * tailw, 14)[..., None] * th["tail_glow"]
    img += core[..., None] * th["core"] * 0.75

    # --- tiles
    tiles = np.zeros_like(img)
    talpha = np.zeros((H, W), np.float32)
    lum = np.clip(core, 0, 1.0)
    deep = th.get("deep", th["tints"][1] * 0.35)
    for r, c, y0, x0, ys, xs, cov, dv in cells:
        sc = s[ys, xs].mean()
        tint = lay.tint[r, c]
        if sc > 0.62 and tint == 0 and lay.alpha[r, c] > 0.78:
            tint = 1
        l = float(lum[ys, xs].mean())
        col = th["tints"][tint] * (0.50 + 0.55 * l)
        if sc > 0.55:
            col = col * (0.95 - 0.12 * min(1, (sc - 0.55) * 2.5))
        if dv > 0:   # pupil / ring tiles: pull toward the deep colour
            k = min(1.0, dv)
            col = col * (1 - k) + deep * k
        a = lay.alpha[r, c] * (0.88 + 0.12 * math.sin(lay.shim_k[r, c] * ph + lay.shim_ph[r, c]))
        tiles[ys, xs] = col
        talpha[ys, xs] = a
        hl = np.clip(col * 1.35 + 0.06, 0, 1)   # faint light seams
        if y0 >= 0:
            tiles[y0, xs] = hl
        if x0 >= 0:
            tiles[ys, x0] = hl
    img = img * (1 - talpha[..., None]) + tiles * talpha[..., None]

    # --- glyphs
    txt = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    td = ImageDraw.Draw(txt)
    G = th["glyphs"]
    for r in range(lay.gh):
        y0 = GRID_OY + r * CELL
        if y0 + CELL > H:
            continue
        for c in range(lay.cw):
            x0 = int(GRID_OX - CELL + c * CHAR_W)
            if x0 < 0 or x0 + CHAR_W > W:
                continue
            cw_ = int(CHAR_W)
            cy_, cx_ = y0 + CELL // 2, x0 + cw_ // 2
            cov = M_sharp[y0:y0 + CELL, x0:x0 + cw_].mean()
            near = Ms[max(0, y0 - 18):y0 + CELL + 18, max(0, x0 - 18):x0 + cw_ + 18].max()
            inside = cov > 0.4 and lay.on[r, c]
            stray = (not inside) and cov < 0.4 and near > 0.3 and lay.stray[r, c] < 0.045
            if not (inside or stray) or not lay.visible(r, c, t):
                continue
            ch = lay.glyph(r, c, t)
            gc = lay.gcol[r, c]
            a = lay.galpha[r, c]
            col = G[gc]
            if stray:
                col = G[1] if lay.stray[r, c] < 0.06 else G[0]
                a *= 0.55
            elif Dt[cy_, cx_] > 0.5:
                col = G[1] if gc in (1, 3) else G[0] * 0.8
            elif lum[cy_, cx_] > 0.85 and gc in (0, 3):
                col = th["hot_glyph"]
            elif s[cy_, cx_] > 0.62 and gc == 0 and lay.stray[r, c] > 0.6:
                col = G[2]
            font = fonts[1] if gc == 3 else fonts[0]
            td.text((x0 + 0.5, y0 + CELL * 0.09), ch, font=font,
                    fill=tuple(int(v * 255) for v in col) + (int(a * 255),))
    ta = np.asarray(txt, np.float32) / 255.0
    ta_rgb, ta_a = ta[..., :3], ta[..., 3:4]
    ta_a = gaussian_filter(ta_a, (0.45, 0.45, 0))
    img = img * (1 - ta_a) + ta_rgb * ta_a
    img += gaussian_filter(ta_rgb * ta_a, (2.5, 2.5, 0)) * 0.25

    # --- core wash on top (screen) so the centre blows out softly
    wash = np.clip(core[..., None] * th["wash"] * 0.50, 0, 1)
    img = 1 - (1 - np.clip(img, 0, 1)) * (1 - wash)

    # --- optics: soft focus, vignette, grain
    img = 0.6 * img + 0.4 * gaussian_filter(img, (1.6, 1.6, 0))
    vig = 1 - 0.28 * (((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
    img *= vig[..., None]
    grain = rng.normal(0, 0.006, img.shape).astype(np.float32)
    if black:
        grain *= np.clip(img.max(2, keepdims=True) * 6, 0, 1)
    img += grain
    if black:
        img = np.clip((img - 0.006) / 0.994, 0, 1)
    img = np.clip(img, 0, 1) ** 1.02
    return Image.fromarray((img * 255 + 0.5).astype(np.uint8))


def render(subj, base_dir=".", theme=None, seed=7, frames=72, fps=None, still=None,
           gif_width=420, out_dir=None, name=None, progress=None, still_pos=None):
    """Render a subject dict. Returns dict with paths: still (and mp4/gif unless still is set)."""
    subj = dict(subj)
    theme_name = theme or subj.get("theme", "ocean")
    th = THEMES[theme_name]
    if subj.get("type", "outline") == "sequence":
        src = SequenceSubject(subj, base_dir)
        fps = fps or round(1000 / src.src_dur * src.interp, 2)
    else:
        src = OutlineSubject(subj, frames)
        fps = fps or 24
    W, H, N = src.W, src.H, src.frames
    global CELL, CHAR_W
    CELL = int(subj.get("cell", 22))          # tile size; glyphs scale with it
    CHAR_W = CELL / 2
    fsize = round(18 * CELL / 22)
    fonts = (ImageFont.truetype(FONT_PATH, fsize), ImageFont.truetype(FONT_BOLD, fsize))
    lay = Layout(W, H, np.random.default_rng(seed))
    out = out_dir or os.path.join(HERE, "out")
    os.makedirs(out, exist_ok=True)
    name = name or (subj["name"] + ("" if theme_name == subj.get("theme", "ocean") else f"_{theme_name}"))
    gain = subj.get("core_gain", 1.6)

    dgain = subj.get("detail", 0.0)
    black = subj.get("background", "black") == "black"

    def frame(i):
        M, heat, s, detail = src.shape(i)
        return compose(M, heat, s, th, lay, i / N, fonts, W, H, seed * 1000 + i, gain, detail, dgain, black)

    res = {"frames": N, "fps": fps}
    if still_pos is not None:
        still = int(round(still_pos * (N - 1)))
        res["index"] = still
    if still is not None:
        p = f"{out}/{name}_still.png"
        frame(int(still) % N).save(p)
        res["still"] = p
        return res

    tmp = tempfile.mkdtemp()
    for i in range(N):
        f = frame(i)
        f.save(f"{tmp}/f{i:04d}.png")
        if i == 0:
            f.save(f"{out}/{name}_still.png")
        if progress:
            progress(i + 1, N)
    mp4 = f"{out}/{name}.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps),
                    "-i", f"{tmp}/f%04d.png", "-c:v", "libx264", "-preset", "slow", "-crf", "15",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4], check=True)
    gif = f"{out}/{name}.gif"
    vf = (f"scale={gif_width}:-1:flags=lanczos,split[a][b];"
          f"[a]palettegen=max_colors=200:stats_mode=diff[p];"
          f"[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps),
                    "-i", f"{tmp}/f%04d.png", "-vf", vf, "-loop", "0", gif], check=True)
    shutil.rmtree(tmp)
    res.update(still=f"{out}/{name}_still.png", mp4=mp4, gif=gif)
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("subject")
    ap.add_argument("--frames", type=int, default=72, help="outline subjects only")
    ap.add_argument("--fps", type=float, default=None)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--theme", default=None, choices=list(THEMES))
    ap.add_argument("--still", type=int, nargs="?", const=0, default=None,
                    help="render only this frame index as a still")
    ap.add_argument("--gif-width", type=int, default=420)
    args = ap.parse_args()
    path = os.path.abspath(args.subject)
    res = render(json.load(open(path)), os.path.dirname(path), args.theme, args.seed, args.frames,
                 args.fps, args.still, args.gif_width,
                 progress=lambda i, n: print(f"\rframe {i}/{n}", end="", flush=True))
    print("\nwrote", {k: v for k, v in res.items()})


if __name__ == "__main__":
    main()
