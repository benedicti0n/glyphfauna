// Emoji-only captions from a preview frame, via Gemini or OpenRouter, called straight from the browser.
// The API key lives only in this browser's localStorage.

const PROMPT =
  "This is one frame of a looping animated wallpaper: a glowing subject built from pixel tiles and " +
  "tiny code characters on a black background. Write a one-line social media caption for it using " +
  "ONLY emoji: 3 to 7 emoji, nothing else. No words, no letters, no numbers, no hashtags, no punctuation, " +
  "no quotes. Capture what the subject is and the mood. Reply with the emoji line only.";

const modelCache = {};

/** Keep only emoji graphemes (incl. ZWJ sequences, skin tones, flags). */
export function emojiOnly(text) {
  const seg = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  const parts = seg ? [...seg.segment(text)].map((s) => s.segment) : [...text];
  const isEmoji = (g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g) && !/[\p{L}\p{N}]/u.test(g.replace(/[⃣️]/g, ""));
  return parts.filter(isEmoji).slice(0, 10).join("");
}

async function json(res) {
  const body = await res.text();
  let data = null;
  try { data = JSON.parse(body); } catch {}
  if (!res.ok) {
    const msg = data?.error?.message || data?.error || body.slice(0, 200) || res.statusText;
    throw new Error(`${res.status}: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`);
  }
  return data;
}

// ---------------------------------------------------------------- Gemini
async function geminiModel(key) {
  if (modelCache.gemini) return modelCache.gemini;
  try {
    const d = await json(await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", { headers: { "x-goog-api-key": key } }));
    const ok = (d.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, ""))
      .filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n));
    ok.sort((a, b) => parseFloat(b.split("-")[1]) - parseFloat(a.split("-")[1]));
    modelCache.gemini = ok[0] || "gemini-flash-latest";
  } catch (e) {
    if (/^4(01|03)/.test(e.message) || /API key/i.test(e.message)) throw e;
    modelCache.gemini = "gemini-flash-latest";
  }
  return modelCache.gemini;
}

async function viaGemini(key, model, b64) {
  model = model || (await geminiModel(key));
  const d = await json(await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: PROMPT }, { inline_data: { mime_type: "image/jpeg", data: b64 } }] }] }),
  }));
  const parts = d?.candidates?.[0]?.content?.parts || [];
  return { text: parts.filter((p) => !p.thought).map((p) => p.text || "").join(""), model };
}

// ---------------------------------------------------------------- OpenRouter
async function openrouterModel() {
  if (modelCache.openrouter) return modelCache.openrouter;
  try {
    const d = await json(await fetch("https://openrouter.ai/api/v1/models"));
    const ok = (d.data || []).filter((m) =>
      /^google\/gemini-[\d.]+-flash/.test(m.id) && !/(image|tts|lite|live|audio|exp)/.test(m.id) &&
      (m.architecture?.input_modalities || []).includes("image"));
    ok.sort((a, b) => (b.created || 0) - (a.created || 0));
    modelCache.openrouter = ok[0]?.id || "google/gemini-2.5-flash";
  } catch {
    modelCache.openrouter = "google/gemini-2.5-flash";
  }
  return modelCache.openrouter;
}

async function viaOpenRouter(key, model, dataUrl) {
  model = model || (await openrouterModel());
  const d = await json(await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "HTTP-Referer": location.origin, "X-Title": "glyphfauna" },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, { type: "image_url", image_url: { url: dataUrl } }] }],
    }),
  }));
  const c = d?.choices?.[0]?.message?.content;
  return { text: Array.isArray(c) ? c.map((p) => p.text || "").join("") : c || "", model };
}

/** canvas -> emoji caption. Retries once if the model replied with no usable emoji. */
export async function captionFromCanvas(canvas, { provider, key, model }) {
  if (!key) throw new Error("Add your API key under CAPTION AI · KEY first.");
  // a smaller JPEG is plenty for a caption and keeps the request light
  const w = 768, h = Math.round((canvas.height * w) / canvas.width);
  const small = document.createElement("canvas"); small.width = w; small.height = h;
  small.getContext("2d").drawImage(canvas, 0, 0, w, h);
  const dataUrl = small.toDataURL("image/jpeg", 0.85);
  const b64 = dataUrl.split(",")[1];
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = provider === "openrouter" ? await viaOpenRouter(key, model, dataUrl) : await viaGemini(key, model, b64);
    const clean = emojiOnly(r.text || "");
    if ([...clean].length >= 1) return { caption: clean, model: r.model };
  }
  throw new Error("The model didn't return any emoji. Try again.");
}
