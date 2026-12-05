"""glyphfauna GUI — run `python gui.py`, it opens in your browser.

Upload a GIF or short video (bright subject on a dark background works best),
or pick a built-in subject, tweak the sliders, preview a frame, then render.
"""
import json, os, shutil, tempfile, time
import gradio as gr
import render as R

HERE = os.path.dirname(os.path.abspath(__file__))
SUBJ = os.path.join(HERE, "subjects")
OUT = os.path.join(HERE, "out")
PRESETS = ["Upload my own", "heart (sample GIF)", "shark (traced outline)"]
THEMES = list(R.THEMES)


def build_subject(preset, upload, fill, cx, cy, lo, hi, interp, core_r, core_g, cell=22, detail=0.0,
                  aspect="16:9 (X post)", bg="Pitch black"):
    canvas = [1280, 720] if aspect.startswith("16") else [736, 1104]
    background = "black" if bg.startswith("Pitch") else "tinted"
    """Turn the GUI state into (subject dict, base_dir)."""
    if preset.startswith("shark"):
        subj = json.load(open(os.path.join(SUBJ, "shark.json")))
        subj["output"] = canvas
        subj["background"] = "black" if bg.startswith("Pitch") else "navy"
        return subj, SUBJ
    if preset.startswith("heart"):
        path, name = os.path.join(SUBJ, "src", "heart.gif"), "heart"
    else:
        if upload is None:
            raise gr.Error("Upload a GIF or video first (or pick a built-in subject).")
        path = upload if isinstance(upload, str) else upload.name
        name = os.path.splitext(os.path.basename(path))[0][:40].replace(" ", "_") or "upload"
    work = tempfile.mkdtemp(prefix="glyph_")
    dst = os.path.join(work, os.path.basename(path))
    shutil.copy(path, dst)
    subj = {
        "name": name, "type": "sequence", "source": os.path.basename(dst),
        "canvas": canvas, "background": background, "fill": fill, "center": [cx, cy],
        "threshold": [lo, max(hi, lo + 0.02)], "interp": int(interp),
        "core_radius": core_r, "core_gain": core_g,
        "cell": int(cell), "detail": float(detail), "detail_radius": 8, "detail_contrast": 0.07,
    }
    return subj, work


def preview(preset, upload, theme, seed, pos, fill, cx, cy, lo, hi, interp, core_r, core_g, cell, detail, aspect, bg):
    subj, base = build_subject(preset, upload, fill, cx, cy, lo, hi, interp, core_r, core_g, cell, detail, aspect, bg)
    res = R.render(subj, base, theme, int(seed), still_pos=pos, out_dir=tempfile.mkdtemp(), name="preview")
    return res["still"], f"Frame {res['index'] + 1} of {res['frames']} · {res['fps']} fps"


def full_render(preset, upload, theme, seed, pos, fill, cx, cy, lo, hi, interp, core_r, core_g, cell, detail, aspect, bg,
                gif_w, progress=gr.Progress()):
    subj, base = build_subject(preset, upload, fill, cx, cy, lo, hi, interp, core_r, core_g, cell, detail, aspect, bg)
    name = f"{subj['name']}_{theme}_s{int(seed)}"
    t0 = time.time()
    res = R.render(subj, base, theme, int(seed), gif_width=int(gif_w), out_dir=OUT, name=name,
                   progress=lambda i, n: progress(i / n, desc=f"Rendering frame {i}/{n}"))
    mb = lambda p: os.path.getsize(p) / 1e6
    info = (f"Done in {time.time() - t0:.0f}s · {res['frames']} frames @ {res['fps']} fps · "
            f"MP4 {mb(res['mp4']):.1f} MB · GIF {mb(res['gif']):.1f} MB"
            + ("  ⚠ GIF is over X's 15 MB limit, lower the GIF width" if mb(res['gif']) > 15 else ""))
    return res["mp4"], [res["mp4"], res["gif"]], info


def on_preset(preset):
    seq = not preset.startswith("shark")
    upload_vis = preset.startswith("Upload")
    theme = "rose" if preset.startswith("heart") else ("ocean" if preset.startswith("shark") else gr.update())
    return (gr.update(visible=upload_vis), gr.update(visible=seq), theme)


CSS = """
.gradio-container {max-width: 1180px !important}
#title h1 {font-family: 'JetBrains Mono', monospace; letter-spacing: 0.04em}
"""

THEME = gr.themes.Base(primary_hue="cyan", neutral_hue="slate")
DARK = "() => { document.body.classList.add('dark'); }"

with gr.Blocks(title="glyphfauna") as app:
    gr.Markdown("# glyphfauna\nGlowing pixel-and-glyph loops, made entirely in code.", elem_id="title")
    with gr.Row():
        with gr.Column(scale=5):
            preset = gr.Radio(PRESETS, value=PRESETS[0], label="Subject")
            upload = gr.File(label="GIF or short video (bright subject on a dark background)",
                             file_types=[".gif", ".webp", ".png", ".mp4", ".mov", ".webm", ".mkv", ".m4v"])
            theme = gr.Radio(THEMES, value="rose", label="Colour theme")
            with gr.Row():
                aspect = gr.Radio(["16:9 (X post)", "2:3 (vertical)"], value="16:9 (X post)", label="Format")
                bg = gr.Radio(["Pitch black", "Tinted"], value="Pitch black", label="Background")
            with gr.Row():
                seed = gr.Number(7, label="Seed (glyph & tile layout)", precision=0)
                dice = gr.Button("🎲 New seed", size="sm")
            with gr.Group(visible=True) as seq_box:
                with gr.Accordion("Shape", open=True):
                    fill = gr.Slider(0.2, 0.95, 0.45, step=0.01, label="Size (width of canvas)")
                    with gr.Row():
                        cx = gr.Slider(0.1, 0.9, 0.5, step=0.01, label="Position X")
                        cy = gr.Slider(0.1, 0.9, 0.48, step=0.01, label="Position Y")
                    with gr.Row():
                        lo = gr.Slider(0.05, 0.9, 0.36, step=0.01, label="Brightness cut-off")
                        hi = gr.Slider(0.1, 1.0, 0.56, step=0.01, label="Fully solid at")
                    gr.Markdown("<small>Shape looks blobby? Raise the cut-off. Parts missing? Lower it.</small>")
                    interp = gr.Slider(1, 3, 2, step=1, label="Smoothness (frame blending)")
                    cell = gr.Slider(12, 28, 22, step=1, label="Tile size (px), smaller = more detail")
                    detail = gr.Slider(0, 2, 0, step=0.05, label="Inner detail (pupils, rings, dark lines)")
                with gr.Accordion("Glow", open=False):
                    core_r = gr.Slider(30, 250, 95, step=5, label="White core size")
                    core_g = gr.Slider(0.3, 2.5, 1.25, step=0.05, label="White core strength")
            with gr.Accordion("Export", open=False):
                gif_w = gr.Slider(240, 736, 420, step=20, label="GIF width (px)")
            pos = gr.Slider(0, 1, 0.55, step=0.01, label="Preview position in loop")
            with gr.Row():
                btn_prev = gr.Button("Preview frame")
                btn_render = gr.Button("Render loop", variant="primary")
        with gr.Column(scale=6):
            still = gr.Image(label="Preview", height=420)
            status = gr.Markdown("")
            video = gr.Video(label="Loop (MP4)", loop=True, autoplay=True, height=420)
            files = gr.File(label="Downloads (MP4 for X, GIF)", file_count="multiple")

    inputs = [preset, upload, theme, seed, pos, fill, cx, cy, lo, hi, interp, core_r, core_g, cell, detail, aspect, bg]
    preset.change(on_preset, preset, [upload, seq_box, theme])
    dice.click(lambda: int(time.time() * 1000) % 100000, None, seed)
    btn_prev.click(preview, inputs, [still, status])
    btn_render.click(full_render, inputs + [gif_w], [video, files, status])

if __name__ == "__main__":
    app.queue().launch(inbrowser=True, css=CSS, theme=THEME, js=DARK)
