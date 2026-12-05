# glyphfauna

Glowing pixel-and-glyph loops, rendered 100% in code. No AI image model, no API.
Turn any GIF or short video, or a hand-traced outline, into a looping wallpaper-style animation for X/Twitter.

## Web app (no install)
`web/` is the same renderer ported to JavaScript. It runs entirely in the browser, so nothing is uploaded
and there's no server to pay for. Drop in a GIF or short video, adjust, render, and download the MP4 + GIF.

**Speed:** rendering runs on the GPU (WebGL2, `web/gpu.js`): every pass is a shader, large glows are blurred at reduced
resolution, characters come from a pre-drawn atlas, and frames go straight from the GPU into the encoder. Output matches
the CPU renderer to within ~1/255 per pixel. Browsers without WebGL2 fall back to the CPU renderer, which uses several cores
via Web Workers. Add `?cpu` to the URL to force the CPU path.

**Deploy on Vercel:** New Project → import this repo → set **Root Directory** to `web` →
Framework Preset **Other** → Deploy. No build step.

**Run locally:** `cd web && python -m http.server 8000`, then open http://localhost:8000.

**Original theme:** keeps the source's own colours. Each tile takes the colour of the part of the source
it covers, and the glow takes the colour of the tiles. **Tile size** goes down to 2 px. The code characters have their own **Character size**
slider (6–36 px). Far left is *auto*: it follows the tile size but never goes below 12 px, so characters stay
readable over tiny tiles.

**Format:** *Original ratio* (default) matches whatever you upload, at its own aspect ratio and framing. *16:9* and
*2:3* fit the subject into a fixed frame with the size and position sliders.

**Audio:** when you upload a video with sound, the MP4 keeps it (the same stretch of time that was converted),
encoded as AAC, which is what X expects. Untick *Keep source audio* to export silent. GIFs never have audio.

**Output resolution (upscale):** 720p, 1080p, 1440p or 4K. The final render is redrawn at that size (tiles, characters
and glow scale with it), not stretched, so it stays crisp. The preview stays at 720p for speed. 1080p is the sharpest
that X shows; 1440p/4K are for wallpaper downloads and take 4–9× longer.

**Text-art caption:** open *CAPTION AI · KEY*, pick Gemini or OpenRouter, paste your API key, then hit **✦ Text art**.
It sends the current preview frame to the model and returns a small multi-line piece of art made only of kaomoji and
symbols (♡ ✧ ◉ ╭╮ ( ˘ ³˘) …). Words, emoji pictures, hashtags and code fences are filtered out, and the art is trimmed to
fit X's 280-character limit (X counts many symbols as 2; the counter shows the X length). Leave *Model* empty to auto-pick
the newest Flash model. The key is stored only in your browser and sent only to the provider you choose.

MP4 export uses WebCodecs (Chrome, Edge, recent Safari). Browsers without it still get the GIF.

## Python version
### Setup
Needs Python 3.10+ and [ffmpeg](https://ffmpeg.org/download.html) on your PATH.
```
pip install -r requirements.txt
```

### GUI
```
python gui.py
```
It opens in your browser:
1. Pick **Upload my own** and drop in a GIF/MP4/MOV/WebM, or use the built-in **heart** or **shark**.
2. Pick the format (16:9 for X posts by default, or 2:3 vertical) and background (pitch black by default).
3. Choose a colour theme: `ocean`, `rose`, `ember`, `aurora` or `violet`.
4. Adjust size, position and brightness cut-off, then hit **Preview frame**.
5. **Render loop** gives you an MP4 (best for X: it loops like a GIF and looks sharper) and a GIF.

Tips: the shape looks blobby → raise the *brightness cut-off*. Parts are missing → lower it.
**New seed** reshuffles the glyphs and tiles without changing the motion.
Bright subject on a dark background works best.

### Command line
```
python render.py subjects/shark.json                    # traced outline, procedural swim
python render.py subjects/heart.json                    # GIF-driven subject
python render.py subjects/heart.json --theme ocean      # same heart, blue palette
python render.py subjects/heart.json --still 40         # just frame 40 as a PNG
```
Output goes to `out/`.

## How it's built (render.py)
1. **Shape.** Either a traced polygon animated in code (tail wave, fin flaps, drift), or the bright area of
   each frame of a GIF/video, cross-faded for smoother motion.
2. **Tiles.** A 22 px grid. A cell becomes a tile when the shape covers most of it, so the outline is a
   staircase of tiles rather than a smooth curve. Tiles are semi-transparent, with a few tinted and faint light seams.
3. **Glow.** A dim, wide halo built from the stepped tile mask, plus a soft white core cloud in the middle of the body.
4. **Glyphs.** JetBrains Mono Light runs (0 8 9 S X …), mostly light, some accent-coloured, a few strays.
   They swap on a loop-safe schedule.
5. **Finish.** A dark background with a coloured dot grid, soft focus, vignette and light grain.

Every animated value uses whole cycles of the loop, so the last frame flows back into the first.

## Subject files
GIF/video subject (`subjects/heart.json`):
```json
{ "name": "heart", "type": "sequence", "source": "src/heart.gif",
  "canvas": [736, 1104], "scale": 3.3, "source_center": [273, 140], "center": [0.5, 0.48],
  "threshold": [0.36, 0.56], "interp": 2, "theme": "rose", "core_radius": 95, "core_gain": 1.25 }
```
Canvas defaults to 1280×720 (16:9). `"background": "black"` (default) gives true #000000 around the subject; `"tinted"` uses the theme's gradient, dots and light leak.

Leave out `scale`/`source_center` and set `"fill": 0.6` to auto-centre and auto-size the subject.

Optional extras:
- `"cell": 15` sets a smaller tile size for more detail (default 22). Glyphs scale with it.
- `"detail": 1.3` keeps thin dark lines inside the shape (pupils, iris rings) by darkening the tiles they cross.
  `detail_radius` and `detail_contrast` tune how thin and how faint a line it catches.

Traced subject (`subjects/shark.json`): `outline` points on the 736×1104 canvas, a `head`→`tail` axis,
a `core` point and fin index ranges `[start, end, amplitude_px, phase]`.

## Themes
Defined in `THEMES` in `render.py`: background, halo, core, tile tints, dot colours and glyph colours.
Copy one to make your own.

## Font
JetBrains Mono (SIL Open Font License, see `assets/fonts/OFL.txt`).

## Branding
`python brand.py` renders the X profile pictures (400×400) and banners (1500×500) into `out/brand/`.
