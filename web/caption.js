// Text-art captions (kaomoji + symbols, several lines) from a preview frame, via Gemini or OpenRouter, called straight from the browser.
// The API key lives only in this browser's localStorage.

const PROMPT =
  "This is one frame of a looping animated wallpaper: a glowing subject built from pixel tiles and tiny code " +
  "characters on a black background. Make a small piece of TEXT ART of this subject for a social media post, " +
  "built only from kaomoji/emoticons and Unicode symbols, for example: ✦ ✧ ⋆ ˚ ☆ ★ ♡ ♥ ◕ ‿ ω ᴥ ° ︶ ⌒ ∿ ≋ ░ ▒ ▓ " +
  "╭ ╮ ╰ ╯ ─ │ ◯ ◉ ● ○ ◜ ◝ ◞ ◟ ⟡ ✺ ❀ ⊹ ˙ ∘ ・ ( ) / \\ _ ^ ~ < > = * . : ' . " +
  "Rules: 3 to 6 lines, at most 18 characters per line. It should resemble the subject's shape and carry its mood; " +
  "it may include a kaomoji face. No words, no emoji pictures, no hashtags, no explanation, no code fences. " +
  "Keep it compact and roughly centered with few leading spaces, because it will be shown in a proportional font. " +
  "Reply with the art only.";

const modelCache = {};
const OK_WORDS = new Set(["XD", "xD", "uwu", "UwU", "owo", "OwO", "QwQ", "TwT", "TT", "T_T", "D:", ":D", ":P", ":p"]);

/** X/Twitter counts most symbols above U+10FF as 2 characters; posts max out at 280. */
export function xLength(text) {
  let n = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    const one = c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037);
    n += one ? 1 : 2;
  }
  return n;
}

const graphemes = (s) => (typeof Intl !== "undefined" && Intl.Segmenter
  ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)].map((x) => x.segment)
  : [...s]);
// emoji pictures = emoji-presentation characters, VS16 or ZWJ sequences (text symbols like ♥ ☆ stay)
const isEmojiPic = (g) => /\p{Emoji_Presentation}|️|‍/u.test(g) && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g);
const isWord = (t) => {
  if (OK_WORDS.has(t)) return false;
  if (t.startsWith("#")) return true;
  if (/^\d+[.,]?$/.test(t)) return true;
  const core = t.replace(/^[(\["'“‘]+|[)\]"'”’.,!?:;]+$/g, "");
  return core.length >= 3 && /^[A-Za-z'’-]+$/.test(core);     // plain Latin word like "cat", "Here:"
};

/** Keep only multi-line text art made of kaomoji and symbols, trimmed to fit X's 280 limit. */
export function textArtOnly(text, limit = 270) {
  let lines = (text || "").replace(/\r/g, "").split("\n")
    .filter((l) => !/^\s*```/.test(l))                                   // code fences
    .map((l) => graphemes(l).filter((g) => !isEmojiPic(g)).join("").replace(/\s+$/, ""))
    .filter((l) => !l.trim() || !l.trim().split(/\s+/).some(isWord));  // drop lines containing plain words
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  lines = lines.filter((l, i) => l.trim() || (lines[i - 1] || "").trim()).slice(0, 8);   // no double blank lines
  const indents = lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length);
  const indent = indents.length ? Math.min(...indents) : 0;
  if (indent > 0) lines = lines.map((l) => l.slice(indent));
  while (lines.length > 1 && xLength(lines.join("\n")) > limit) lines.pop();
  const out = lines.join("\n");
  return /[^\p{L}\p{N}\s]/u.test(out) ? out : "";
}

/** One-line version (kept for compatibility). */
export function emoticonsOnly(text) { return textArtOnly(text).split("\n")[0] || ""; }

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

/** canvas -> text-art caption (kaomoji + symbols). Retries once if the reply was not usable art. */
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
    const clean = textArtOnly(r.text || "");
    if (clean && (clean.includes("\n") || attempt === 1)) return { caption: clean, model: r.model, xlen: xLength(clean) };
  }
  throw new Error("The model didn't return usable text art. Try again.");
}
