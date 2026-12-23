/* Draft Desk: the built-in voice's worker (Read aloud, js/builtin-voice.js).

   Runs Kokoro, an open-source voice model, on the student's own computer, away from the page so
   the screen never freezes. The draft's text never leaves the computer. The first time, it
   downloads the model (about 90 MB, from Hugging Face) and ONNX Runtime's WebAssembly file
   (about 20 MB, from jsDelivr); both are kept in the browser's Cache Storage, so later it works
   offline. Messages in: {type: "load"} and {type: "say", id, text, voice, speed}. Messages out:
   {type: "progress", file, loaded, total}, {type: "starting"} (the model file is here and is being
   started), {type: "ready"} (whichever message asked for the model), {type: "audio", id, audio,
   rate, ms} (ms: how long it took to make) and {type: "error", id, message}. */
import { KokoroTTS, env } from "../vendor/kokoro.web.js";

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
// The WebAssembly file that matches the ONNX Runtime inside vendor/kokoro.web.js
// (Transformers.js 3.5.1). Change both together.
const WASM = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/ort-wasm-simd-threaded.jsep.wasm";
const CACHE = "draft-desk-voice";

let ready = null;

/* A file from the cache, or downloaded (with progress) and put in the cache. */
async function cachedFile(url) {
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) return await hit.blob();
  } catch (e) {
    cache = null;
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    self.postMessage({ type: "progress", file: "ort-wasm-simd-threaded.jsep.wasm", loaded, total });
  }
  const blob = new Blob(parts, { type: "application/wasm" });
  if (cache) {
    try {
      await cache.put(url, new Response(blob, { headers: { "content-type": "application/wasm" } }));
    } catch (e) {
      /* a full disk: it still works this time */
    }
  }
  return blob;
}

function load() {
  if (!ready) {
    ready = (async () => {
      const wasm = await cachedFile(WASM);
      env.wasmPaths = { wasm: URL.createObjectURL(wasm) };
      const tts = await KokoroTTS.from_pretrained(MODEL, {
        dtype: "q8",
        device: "wasm",
        progress_callback: (p) => {
          if (p && p.status === "progress") self.postMessage({ type: "progress", file: p.file, loaded: p.loaded, total: p.total });
          else if (p && p.status === "done" && /\.onnx$/.test(p.file || "")) self.postMessage({ type: "starting" });
        },
      });
      self.postMessage({ type: "ready" });
      return tts;
    })();
    ready.catch(() => (ready = null));
  }
  return ready;
}

self.onmessage = async (e) => {
  const m = e.data || {};
  try {
    if (m.type === "load") {
      const had = !!ready;
      await load();
      if (had) self.postMessage({ type: "ready" });
    } else if (m.type === "say") {
      const tts = await load();
      const from = performance.now();
      const out = await tts.generate(String(m.text || ""), { voice: m.voice, speed: Number(m.speed) || 1 });
      const audio = out.audio;
      self.postMessage({ type: "audio", id: m.id, audio, rate: out.sampling_rate, ms: performance.now() - from }, [audio.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: "error", id: m.id, message: String((err && err.message) || err) });
  }
};
