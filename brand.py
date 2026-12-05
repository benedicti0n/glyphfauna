"""Render X/Twitter branding (profile picture + banner) in the glyphfauna style.

    python brand.py            -> out/brand/pfp_<theme>.png (400x400) and banner_<theme>.png (1500x500)
"""
import math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.ndimage import gaussian_filter
import render as R

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out", "brand")
HEAVY = os.path.join(HERE, "assets/fonts/JetBrainsMono-ExtraBold.ttf")
LIGHT = os.path.join(HERE, "assets/fonts/JetBrainsMono-Light.ttf")


def text_mask(text, W, H, size, center=(0.5, 0.5), font=HEAVY, tracking=0):
    img = Image.new("L", (W * 2, H * 2), 0)
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(font, size * 2)
    # lay out with tracking
    widths = [d.textlength(ch, font=f) for ch in text]
    total = sum(widths) + tracking * 2 * (len(text) - 1)
    x = W * 2 * center[0] - total / 2
    bbox = d.textbbox((0, 0), "G", font=f)
    y = H * 2 * center[1] - (bbox[1] + bbox[3]) / 2
    for ch, w in zip(text, widths):
        d.text((x, y), ch, font=f, fill=255)
        x += w + tracking * 2
    return np.asarray(img.resize((W, H), Image.BOX), np.float32) / 255.0


def paint(M, W, H, theme, cell, seed, core_radius=None, core_gain=1.6, t=0.3):
    R.CELL = cell
    R.CHAR_W = cell / 2
    fs = round(18 * cell / 22)
    fonts = (ImageFont.truetype(R.FONT_PATH, fs), ImageFont.truetype(R.FONT_BOLD, fs))
    lay = R.Layout(W, H, np.random.default_rng(seed))
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    cy, cx = (M * yy).sum() / M.sum(), (M * xx).sum() / M.sum()
    r = core_radius or max(W, H) * 0.3
    heat = np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / r ** 2))
    s = np.zeros_like(M)
    return R.compose(M, heat, s, R.THEMES[theme], lay, t, fonts, W, H, seed, core_gain, None, 0.0, True)


def pfp(theme, seed=11):
    W = H = 800                     # render at 2x, deliver 400x400
    M = text_mask("G", W, H, 560, center=(0.5, 0.53))
    img = paint(M, W, H, theme, cell=28, seed=seed, core_radius=260, core_gain=1.3)
    return img.resize((400, 400), Image.LANCZOS)


def banner(theme, seed=5):
    W, H = 1500, 500
    M = text_mask("GLYPHFAUNA", W, H, 150, center=(0.5, 0.44), tracking=26)
    img = paint(M, W, H, theme, cell=11, seed=seed, core_radius=700, core_gain=0.95)
    # quiet tagline under the wordmark
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(LIGHT, 22)
    tag = "creatures made of light and code"
    w = d.textlength(tag, font=f)
    col = tuple(int(v * 255 * 0.75) for v in R.THEMES[theme]["glyphs"][0])
    d.text(((W - w) / 2, H * 0.80), tag, font=f, fill=col)
    return img


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for th in ("ocean", "violet", "rose"):
        pfp(th).save(f"{OUT}/pfp_{th}.png")
        banner(th).save(f"{OUT}/banner_{th}.png")
        print("wrote", th)
