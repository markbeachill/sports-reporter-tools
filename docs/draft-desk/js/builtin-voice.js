/* Draft Desk: Read aloud's built-in voice, which students see as the
   Downloaded voice (Kokoro, an open-source voice model).

   The page side: it starts js/voice-worker.js, asks it for one sentence of speech at a time and
   plays it with Web Audio. Nothing is sent anywhere: the model runs on this computer. The model
   is downloaded once, only when the student asks for it (Settings, Read aloud, or Choose a voice),
   and kept in the browser's Cache Storage; Remove deletes it again.

   window.DraftDeskBuiltinVoice = {supported, isDownloaded(), download(onProgress), remove(),
   isReady(), expect(text), speak(text, {voice, rate, onStage}), prefetch(text, {voice, rate})}.
   speak returns {done, cancel}: done resolves when the sentence has been read, or rejects with
   an Error. onStage is told "loading" (the model is starting, once each time the app is opened),
   "making" (the sentence's speech) and "playing". expect says about how many milliseconds
   the wait for a sentence will be, from earlier waits on this computer (0: not known yet). */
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
  // One sentence is sent to the worker at a time, so that a sentence no longer wanted (the
  // student has moved on) never holds up the one that is.
  let busy = null; // the sentence being made: {id, key, text, opts, from, resolve, reject}
  let queue = []; // sentences still to be made, in order
  let loadWaiters = [];
  let onProgress = null;
  const files = new Map(); // file → {loaded, total}
  const made = new Map(); // "voice|rate|text" → Promise<{audio, rate}>
  let audioCtx = null;
  let ready = false; // the model has started
  let loadFrom = 0; // when reading first asked for the model
  let stage = null; // the onStage of the sentence being waited for
  // How long this computer takes: {load: ms to start the model, perChar: ms to make a character}.
  const PACE = "dd-voice-pace";

  function pace() {
    try {
      const p = JSON.parse(root.localStorage.getItem(PACE)) || {};
      return { load: Number(p.load) || 0, perChar: Number(p.perChar) || 0 };
    } catch (e) {
      return { load: 0, perChar: 0 };
    }
  }
  function learn(name, ms) {
    const p = pace();
    p[name] = p[name] ? (p[name] + ms) / 2 : ms;
    try {
      root.localStorage.setItem(PACE, JSON.stringify(p));
    } catch (e) {
      /* the bar just stays without an estimate */
    }
  }
  function expect(text) {
    const p = pace();
    if (!p.perChar || (!ready && !p.load)) return 0;
    const all = (ready ? 0 : p.load) + p.perChar * String(text || "").length;
    // Already being made while the last sentence was read: only the rest of it.
    return busy && busy.text === text ? Math.max(1000, all - (performance.now() - busy.from)) : all;
  }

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
      } else if (m.type === "starting") {
        if (onProgress) onProgress({ starting: true });
      } else if (m.type === "ready") {
        ready = true;
        if (loadFrom) learn("load", performance.now() - loadFrom);
        loadFrom = 0;
        if (stage) stage("making");
        loadWaiters.forEach((w) => w.resolve());
        loadWaiters = [];
      } else if (m.type === "audio" && busy && busy.id === m.id) {
        if (m.ms && busy.text.length) learn("perChar", m.ms / busy.text.length);
        busy.resolve({ audio: m.audio, rate: m.rate });
        busy = null;
        next();
      } else if (m.type === "error") {
        const err = new Error(m.message || "The voice did not work");
        if (m.id && busy && busy.id === m.id) {
          busy.reject(err);
          busy = null;
          loadFrom = 0;
          next();
        } else {
          loadWaiters.forEach((w) => w.reject(err));
          loadWaiters = [];
        }
      }
    };
    worker.onerror = (e) => {
      const err = new Error((e && e.message) || "The voice could not start");
      loadWaiters.forEach((w) => w.reject(err));
      loadWaiters = [];
      for (const job of busy ? [busy, ...queue] : queue) job.reject(err);
      busy = null;
      queue = [];
      worker = null;
      ready = false;
      loadFrom = 0;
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
    if (!supported) return Promise.reject(new Error("This browser cannot run the voice"));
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
    ready = false;
    loadFrom = 0;
    busy = null;
    queue = [];
    made.clear();
    for (const name of CACHES) {
      try {
        await root.caches.delete(name);
      } catch (e) {
        /* nothing to remove */
      }
    }
  }

  function next() {
    if (busy || !queue.length) return;
    busy = queue.shift();
    busy.from = performance.now();
    // Not timed while the model is being downloaded.
    if (!ready && !loadFrom && !loadWaiters.length) loadFrom = busy.from;
    start().postMessage({ type: "say", id: busy.id, text: busy.text, voice: busy.opts.voice, speed: busy.opts.rate });
  }

  const keyOf = (text, opts) => `${opts.voice}|${opts.rate}|${text}`;

  function make(text, opts) {
    const key = keyOf(text, opts);
    if (!made.has(key)) {
      const p = new Promise((resolve, reject) => {
        queue.push({ id: nextId++, key, text, opts, resolve, reject });
      });
      next();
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
    const tell = (name) => opts.onStage && !cancelled && opts.onStage(name);
    stage = tell;
    // This sentence is wanted now: forget any others not started.
    queue = queue.filter((job) => job.key === keyOf(text, opts) || !made.delete(job.key));
    tell(ready ? "making" : "loading");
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
        if (stage === tell) stage = null;
        tell("playing");
      }, reject);
    });
    return {
      done,
      cancel() {
        cancelled = true;
        if (stage === tell) stage = null;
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

  root.DraftDeskBuiltinVoice = { supported, isDownloaded, download, remove, isReady: () => ready, expect, speak, prefetch };
})(typeof self !== "undefined" ? self : this);
