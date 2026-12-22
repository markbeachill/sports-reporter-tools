/* Draft Desk: Read aloud's built-in voice (Kokoro, an open-source voice model).

   The page side: it starts js/voice-worker.js, asks it for one sentence of speech at a time and
   plays it with Web Audio. Nothing is sent anywhere: the model runs on this computer. The model
   is downloaded once, only when the student asks for it (Better voices, in the reading view),
   and kept in the browser's Cache Storage; Remove deletes it again.

   window.DraftDeskBuiltinVoice = {supported, isDownloaded(), download(onProgress), remove(),
   speak(text, {voice, rate}), prefetch(text, {voice, rate})}. speak returns {done, cancel}:
   done resolves when the sentence has been read, or rejects with an Error. */
(function (root) {
  "use strict";

  const MODEL_FILE = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx";
  // Cache Storage names: ours (the WebAssembly file), Transformers.js's (the model) and kokoro-js's (voices).
  const CACHES = ["draft-desk-voice", "transformers-cache", "kokoro-voices"];
  const supported =
    typeof root.Worker === "function" &&
    typeof root.caches !== "undefined" &&
    typeof root.WebAssembly === "object" &&
    typeof (root.AudioContext || root.webkitAudioContext) === "function";

  let worker = null;
  let nextId = 1;
  const waiting = new Map(); // id → {resolve, reject}
  let loadWaiters = [];
  let onProgress = null;
  const files = new Map(); // file → {loaded, total}
  const made = new Map(); // "voice|rate|text" → Promise<{audio, rate}>
  let audioCtx = null;

  function start() {
    if (worker) return worker;
    worker = new Worker(new URL("js/voice-worker.js", root.location.href.replace(/[^/]*$/, "")), { type: "module" });
    worker.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === "progress") {
        files.set(m.file, { loaded: m.loaded || 0, total: m.total || 0 });
        if (onProgress) {
          let loaded = 0;
          let total = 0;
          for (const f of files.values()) {
            loaded += f.loaded;
            total += f.total;
          }
          onProgress({ loaded, total });
        }
      } else if (m.type === "ready") {
        loadWaiters.forEach((w) => w.resolve());
        loadWaiters = [];
      } else if (m.type === "audio" && waiting.has(m.id)) {
        waiting.get(m.id).resolve({ audio: m.audio, rate: m.rate });
        waiting.delete(m.id);
      } else if (m.type === "error") {
        const err = new Error(m.message || "The built-in voice did not work");
        if (m.id && waiting.has(m.id)) {
          waiting.get(m.id).reject(err);
          waiting.delete(m.id);
        } else {
          loadWaiters.forEach((w) => w.reject(err));
          loadWaiters = [];
        }
      }
    };
    worker.onerror = (e) => {
      const err = new Error((e && e.message) || "The built-in voice could not start");
      loadWaiters.forEach((w) => w.reject(err));
      loadWaiters = [];
      waiting.forEach((w) => w.reject(err));
      waiting.clear();
      worker = null;
    };
    return worker;
  }

  /* Is the model already on this computer? (Checks the cache; downloads nothing.) */
  async function isDownloaded() {
    if (!supported) return false;
    try {
      const c = await root.caches.open("transformers-cache");
      return !!(await c.match(MODEL_FILE));
    } catch (e) {
      return false;
    }
  }

  /* Download the model (once) and get it ready. onProgress({loaded, total}) in bytes. */
  function download(progress) {
    if (!supported) return Promise.reject(new Error("This browser cannot run the built-in voice"));
    onProgress = progress || null;
    files.clear();
    return new Promise((resolve, reject) => {
      loadWaiters.push({ resolve, reject });
      start().postMessage({ type: "load" });
    }).finally(() => (onProgress = null));
  }

  async function remove() {
    if (worker) worker.terminate();
    worker = null;
    made.clear();
    for (const name of CACHES) {
      try {
        await root.caches.delete(name);
      } catch (e) {
        /* nothing to remove */
      }
    }
  }

  function make(text, opts) {
    const key = `${opts.voice}|${opts.rate}|${text}`;
    if (!made.has(key)) {
      const p = new Promise((resolve, reject) => {
        const id = nextId++;
        waiting.set(id, { resolve, reject });
        start().postMessage({ type: "say", id, text, voice: opts.voice, speed: opts.rate });
      });
      p.catch(() => made.delete(key));
      made.set(key, p);
      // Keep only the last few sentences.
      while (made.size > 6) made.delete(made.keys().next().value);
    }
    return made.get(key);
  }

  /* Start making the next sentence while this one is read, so there is no gap. */
  function prefetch(text, opts) {
    if (supported && text) make(text, opts).catch(() => {});
  }

  function speak(text, opts) {
    let source = null;
    let cancelled = false;
    let finish = null;
    const done = new Promise((resolve, reject) => {
      finish = resolve;
      make(text, opts).then(({ audio, rate }) => {
        if (cancelled) return resolve();
        const Ctx = root.AudioContext || root.webkitAudioContext;
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === "suspended") audioCtx.resume();
        const buf = audioCtx.createBuffer(1, audio.length, rate);
        buf.copyToChannel(audio, 0);
        source = audioCtx.createBufferSource();
        source.buffer = buf;
        source.connect(audioCtx.destination);
        source.onended = () => resolve();
        source.start();
      }, reject);
    });
    return {
      done,
      cancel() {
        cancelled = true;
        if (source) {
          source.onended = null;
          try {
            source.stop();
          } catch (e) {
            /* already stopped */
          }
        }
        finish();
      },
    };
  }

  root.DraftDeskBuiltinVoice = { supported, isDownloaded, download, remove, speak, prefetch };
})(typeof self !== "undefined" ? self : this);
