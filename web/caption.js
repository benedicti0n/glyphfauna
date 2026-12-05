// Emoticon-only captions (text faces / kaomoji) from a preview frame, via Gemini or OpenRouter, called straight from the browser.
// The API key lives only in this browser's localStorage.

const PROMPT =
  "This is one frame of a looping animated wallpaper: a glowing subject built from pixel tiles and " +
  "tiny code characters on a black background. Write a one-line social media caption for it using ONLY " +
  "emoticons: text faces and kaomoji made of keyboard and Unicode symbols, for example ^_^  (◕‿◕)  " +
  "(╯°□°)╯  ʕ•ᴥ•ʔ  (ಠ_ಠ)  ~(˘▾˘~)  (=^･ω･^=)  ( ˘ ³˘)♥. Use 1 to 3 emoticons separated by spaces. " +
  "No emoji pictures, no words, no hashtags, no quotes, no explanation. Pick emoticons that fit what the " +
  "subject is and its mood. Reply with the emoticon line only.";

const modelCache = {};
const OK_WORDS = new Set(["XD", "xD", "uwu", "UwU", "owo", "OwO", "QwQ", "TwT", "TT", "T_T", "D:", ":D", ":P", ":p"]);

/** Keep only emoticons/kaomoji: drop emoji pictures, plain words, hashtags and numbers. */
export function emoticonsOnly(text) {
  const line = (text || "").split(/\r?\n/).map((l) => l.trim()).find((l) => l.length) || "";
  const seg = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  const graphemes = seg ? [...seg.segment(line)].map((s) => s.segment) : [...line];
  // emoji pictures = emoji-presentation characters, VS16 or ZWJ sequences (text symbols like ♥ ☆ stay)
  const noEmoji = graphemes.filter((g) => !(/\p{Emoji_Presentation}|️|‍/u.test(g) && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g))).join("");
  const tokens = noEmoji.replace(/^[`"'“”‘’]+|[`"'“”‘’]+$/g, "").split(/\s+/).filter(Boolean);
  const isWord = (t) => {
    if (OK_WORDS.has(t)) return false;
    if (t.startsWith("#")) return true;
    if (/^\d+[.,]?$/.test(t)) return true;
    const core = t.replace(/^[(\["'“‘]+|[)\]"'”’.,!?:;]+$/g, "");
    return core.length >= 2 && /^[A-Za-z'’-]+$/.test(core);   // plain Latin word like "cat", "Here:"
  };
  const kept = tokens.filter((t) => !isWord(t));
  const out = kept.join(" ").slice(0, 80).trim();
  return /[^\p{L}\p{N}\s]/u.test(out) ? out : "";   // must contain at least one symbol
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

/** canvas -> emoticon caption. Retries once if the model replied with nothing usable. */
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
    const clean = emoticonsOnly(r.text || "");
    if (clean.length >= 2) return { caption: clean, model: r.model };
  }
  throw new Error("The model didn't return any emoticons. Try again.");
}
