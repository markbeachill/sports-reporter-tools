/* Draft Desk: how the student uses AI. No DOM, so it can be tested with Node
   (node src/draft-desk/test-core.mjs). Loaded in the browser as window.DraftDeskAI.

   Three modes, chosen in Settings:
   - "paste"  (default): copy the prompt and open the student's own chat app.
   - "signin": sign in with an AI service (OpenRouter on the web and desktop;
               ChatGPT in the desktop app only).
   - "apikey": the student's own API key (OpenAI, Anthropic, Google, OpenRouter) or a
               model on their own computer (Ollama).

   This file holds the catalogues (chat apps, providers, models), builds each provider's
   HTTP request, reads its reply, and has the PKCE helpers for sign-in. It never decides
   what goes into the draft: replies go to Feedback through the same reader as a paste.

   Model ids were checked against each provider's own documentation in December 2026.
   Providers retire models often: every model list also accepts a model id typed by hand,
   and "Load the list" asks the provider for its current models. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskAI = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MODES = ["paste", "signin", "apikey"];

  // Chat apps for copy and paste. Each opens a new chat in a new tab.
  const CHAT_APPS = [
    { id: "chatgpt", name: "ChatGPT", url: "https://chatgpt.com/" },
    { id: "claude", name: "Claude", url: "https://claude.ai/new" },
    { id: "gemini", name: "Gemini", url: "https://gemini.google.com/app" },
    { id: "copilot", name: "Microsoft Copilot", url: "https://copilot.microsoft.com/" },
    { id: "lechat", name: "Le Chat (Mistral)", url: "https://chat.mistral.ai/chat" },
    { id: "custom", name: "Another chat (your own link)", url: "" },
    { id: "none", name: "Just copy (don't open a chat)", url: "" },
  ];

  /* API providers. `browser` says whether a web page may call it directly (CORS).
     All four cloud providers allow it; Anthropic needs its opt-in header. In the desktop app
     every call goes through the app's main process instead, so CORS never applies there. */
  const PROVIDERS = {
    openai: {
      name: "OpenAI",
      keyHint: "Starts with sk-. Create one at platform.openai.com, API keys.",
      keyUrl: "https://platform.openai.com/api-keys",
      models: [
        { id: "gpt-6.2-sol", label: "GPT-6.2 Sol (balanced)" },
        { id: "gpt-6.3-astra", label: "GPT-6.3 Astra (most capable, dearer)" },
        { id: "gpt-6.1-terra", label: "GPT-6.1 Terra (fast)" },
        { id: "gpt-6-luna", label: "GPT-6 Luna (cheapest)" },
      ],
      browser: true,
    },
    anthropic: {
      name: "Anthropic (Claude)",
      keyHint: "Starts with sk-ant-. Create one at platform.claude.com, API keys.",
      keyUrl: "https://platform.claude.com/settings/keys",
      models: [
        { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (balanced)" },
        { id: "claude-opus-5-5", label: "Claude Opus 5.5 (most capable, dearer)" },
        { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (fast, cheapest)" },
      ],
      browser: true,
    },
    google: {
      name: "Google (Gemini)",
      keyHint: "Create a key in Google AI Studio, Get API key.",
      keyUrl: "https://aistudio.google.com/apikey",
      models: [
        { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (balanced)" },
        { id: "gemini-4-argon", label: "Gemini 4 Argon (most capable, dearer)" },
        { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (fast, cheapest)" },
      ],
      browser: true,
    },
    openrouter: {
      name: "OpenRouter",
      keyHint: "Starts with sk-or-. Create one at openrouter.ai, Keys, or use Sign in instead.",
      keyUrl: "https://openrouter.ai/settings/keys",
      models: [
        // Other models: "Load the list" fetches OpenRouter's current list (free ones first).
        { id: "openrouter/free", label: "Free models (OpenRouter picks one)" },
      ],
      browser: true,
    },
    ollama: {
      name: "Ollama (a model on your own computer)",
      keyHint: "No key needed. Install Ollama from ollama.com and download a model first.",
      keyUrl: "https://ollama.com/download",
      models: [],
      browser: true, // only if OLLAMA_ORIGINS allows this site: see ollamaWebHelp()
      noKey: true,
      defaultBase: "http://localhost:11434",
    },
    chatgpt: {
      name: "ChatGPT (your Plus or Pro plan)",
      keyHint: "",
      models: [
        // The model in OpenAI's sign-in examples. "Load the list" shows what this account can use.
        { id: "gpt-6.2-sol", label: "GPT-6.2 Sol" },
      ],
      browser: false,
      desktopOnly: true,
      signIn: true,
    },
  };

  const API_PROVIDERS = ["openai", "anthropic", "google", "openrouter", "ollama"];
  const SIGNIN_PROVIDERS = ["openrouter", "chatgpt"];

  // Hosts the desktop app's main process will talk to for the page. Nothing else.
  const ALLOWED_HOSTS = [
    "api.openai.com",
    "api.anthropic.com",
    "generativelanguage.googleapis.com",
    "openrouter.ai",
    "localhost",
    "127.0.0.1",
  ];

  const MAX_OUTPUT_TOKENS = 16000;
  const ANTHROPIC_VERSION = "2026-10-21";
  const APP_TITLE = "Sports Reporter";
  const SITE = "https://markbeachill.github.io/sports-reporter-tools/app/";

  function defaultModel(provider) {
    const p = PROVIDERS[provider];
    return p && p.models.length ? p.models[0].id : "";
  }

  function chatApp(id) {
    return CHAT_APPS.find((a) => a.id === id) || CHAT_APPS[0];
  }

  /* The link "Copy and open" should open, or "" for none. Only http(s) links are used. */
  function chatLink(settings) {
    const a = chatApp(settings && settings.chatApp);
    if (a.id === "none") return "";
    const url = a.id === "custom" ? String((settings && settings.chatUrl) || "").trim() : a.url;
    return /^https?:\/\/[^\s]+$/i.test(url) ? url : "";
  }

  function chatAppName(settings) {
    const a = chatApp(settings && settings.chatApp);
    if (a.id === "custom") {
      try {
        return new URL(chatLink(settings)).hostname || "your chat";
      } catch (e) {
        return "your chat";
      }
    }
    return a.name;
  }

  /* Messages are [{ role: "user" | "assistant", content }]: the prompt first, then any
     follow-up turns. Each builder returns { url, method, headers, body, stream }. */
  function buildRequest(provider, opts) {
    const model = opts.model || defaultModel(provider);
    const messages = (opts.messages || []).filter((m) => m && m.content);
    if (!messages.length) throw new Error("Nothing to send.");
    const key = opts.key || "";
    const json = { "Content-Type": "application/json" };
    switch (provider) {
      case "openai":
        return {
          url: "https://api.openai.com/v1/responses",
          method: "POST",
          headers: Object.assign({ Authorization: "Bearer " + key }, json),
          body: JSON.stringify({
            model,
            input: messages.map((m) => ({ role: m.role, content: m.content })),
            store: false,
            max_output_tokens: MAX_OUTPUT_TOKENS,
          }),
        };
      case "chatgpt":
        // Sign in with ChatGPT (open-source route): the same Responses endpoint, with the
        // signed-in access token. The flow requires store: false and stream: true.
        return {
          url: "https://api.openai.com/v1/responses",
          method: "POST",
          headers: Object.assign({ Authorization: "Bearer " + key, Accept: "text/event-stream" }, json),
          body: JSON.stringify({
            model,
            input: messages.map((m) => ({ role: m.role, content: m.content })),
            store: false,
            stream: true,
          }),
          stream: "openai-sse",
        };
      case "anthropic":
        return {
          url: "https://api.anthropic.com/v1/messages",
          method: "POST",
          headers: Object.assign(
            {
              "x-api-key": key,
              "anthropic-version": ANTHROPIC_VERSION,
              // Anthropic's opt-in for calls straight from a browser page (CORS).
              "anthropic-dangerous-direct-browser-access": "true",
            },
            json
          ),
          body: JSON.stringify({ model, max_tokens: MAX_OUTPUT_TOKENS, messages: messages.map((m) => ({ role: m.role, content: m.content })) }),
        };
      case "google":
        return {
          url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          method: "POST",
          headers: Object.assign({ "x-goog-api-key": key }, json),
          body: JSON.stringify({
            contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
          }),
        };
      case "openrouter":
        return {
          url: "https://openrouter.ai/api/v1/chat/completions",
          method: "POST",
          headers: Object.assign({ Authorization: "Bearer " + key, "HTTP-Referer": SITE, "X-Title": APP_TITLE }, json),
          body: JSON.stringify({ model, messages: messages.map((m) => ({ role: m.role, content: m.content })) }),
        };
      case "ollama": {
        const base = ollamaBase(opts.base);
        return {
          url: base + "/api/chat",
          method: "POST",
          headers: json,
          body: JSON.stringify({ model, stream: false, messages: messages.map((m) => ({ role: m.role, content: m.content })) }),
        };
      }
      default:
        throw new Error("Unknown AI provider: " + provider);
    }
  }

  function ollamaBase(base) {
    let b = String(base || PROVIDERS.ollama.defaultBase).trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(b)) b = "http://" + b;
    return b;
  }

  /* Read the text of a reply. Returns { text, model, stop } or throws with a plain message. */
  function readResponse(provider, data) {
    if (!data || typeof data !== "object") throw new Error("The AI service sent back something Sports Reporter could not read.");
    if (data.error) throw new Error(errorText(provider, 0, data));
    let text = "";
    let stop = "";
    switch (provider) {
      case "openai":
      case "chatgpt": {
        if (typeof data.output_text === "string") text = data.output_text;
        else {
          for (const item of data.output || []) {
            if (item.type !== "message") continue;
            for (const c of item.content || []) if (c.type === "output_text" && c.text) text += c.text;
          }
        }
        stop = data.status === "incomplete" ? "incomplete" : "";
        break;
      }
      case "anthropic":
        text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
        stop = data.stop_reason === "max_tokens" ? "incomplete" : data.stop_reason === "refusal" ? "refusal" : "";
        break;
      case "google": {
        const cand = (data.candidates || [])[0];
        if (!cand) {
          const why = data.promptFeedback && data.promptFeedback.blockReason;
          throw new Error(why ? `Google did not answer (${why}).` : "Google sent back no answer.");
        }
        text = ((cand.content && cand.content.parts) || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
        stop = cand.finishReason === "MAX_TOKENS" ? "incomplete" : "";
        break;
      }
      case "openrouter": {
        const ch = (data.choices || [])[0];
        text = ch && ch.message ? contentText(ch.message.content) : "";
        stop = ch && ch.finish_reason === "length" ? "incomplete" : "";
        break;
      }
      case "ollama":
        text = data.message ? String(data.message.content || "") : "";
        stop = data.done_reason === "length" ? "incomplete" : "";
        break;
      default:
        throw new Error("Unknown AI provider: " + provider);
    }
    text = String(text || "").trim();
    if (!text) throw new Error("The AI service answered, but with no text.");
    return { text, model: data.model || data.modelVersion || "", stop };
  }

  function contentText(c) {
    if (typeof c === "string") return c;
    if (Array.isArray(c)) return c.map((p) => (typeof p === "string" ? p : p && p.text) || "").join("");
    return "";
  }

  /* Read an OpenAI Responses stream (server-sent events) into { text, status, error }. */
  async function streamResponse(body, notify) {
    let tail="",text="",status="",error="";
    for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
      const parts=(tail+chunk).split(/\r?\n\r?\n/);
      tail=parts.pop();
      const result=readOpenAiSse(parts.join("\n\n"));
      text+=result.text;
      if(result.text || parts.length) notify({delta:result.text});
      status=result.status;
      error=result.error;
      if(status) break;
    }
    if(!status && tail) {
      const last=readOpenAiSse(tail);
      text+=last.text;
      if(last.text) notify({delta:last.text});
      status=last.status;
      error=last.error;
    }
    return {text,status,error};
  }

  function readOpenAiSse(raw) {
    let text = "";
    let status = "";
    let error = "";
    for (const block of String(raw).split(/\r?\n\r?\n/)) {
      const data = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (!data || data === "[DONE]") continue;
      let ev;
      try {
        ev = JSON.parse(data);
      } catch (e) {
        continue;
      }
      if (ev.type === "response.output_text.delta" && typeof ev.delta === "string") text += ev.delta;
      else if (ev.type === "response.completed") status = "completed";
      else if (ev.type === "response.incomplete") status = "incomplete";
      else if (ev.type === "response.failed") {
        status = "failed";
        error = (ev.response && ev.response.error && (ev.response.error.code || ev.response.error.message)) || "failed";
      } else if (ev.type === "error") {
        status = "failed";
        error = ev.code || ev.message || (ev.error && (ev.error.code || ev.error.message)) || "error";
      }
    }
    return { text, status, error };
  }

  /* A short, plain explanation of a failed call. */
  function errorText(provider, status, data) {
    const name = (PROVIDERS[provider] && PROVIDERS[provider].name) || "The AI service";
    let detail = "";
    if (data && typeof data === "object") {
      const e = data.error;
      detail = (e && (e.message || e.code || (typeof e === "string" ? e : ""))) || data.message || "";
    } else if (typeof data === "string") detail = data.slice(0, 200);
    detail = String(detail || "").replace(/\s+/g, " ").trim().slice(0, 240);
    const d = detail ? ": " + detail.replace(/[.\s]*$/, ".") : ".";
    const code = String((data && data.error && data.error.code) || detail);
    if (/subscription_sharing_usage_limit_exceeded/.test(code)) return "Your ChatGPT plan's limit for other apps has been reached for now. You can check it in ChatGPT, Settings, Usage.";
    if (/subscription_sharing_user_not_eligible/.test(code)) return "This ChatGPT account cannot share its plan with other apps (it needs Plus or Pro).";
    if (/subscription_sharing_usage_unavailable/.test(code)) return "ChatGPT plan use is not available just now. Try again later.";
    if (status === 401 || status === 403) return `${name} did not accept the key or sign-in${d} Check it in Settings.`;
    if (status === 402) return `${name} says there is no credit left on this account${d}`;
    if (status === 404) return `${name} could not find that model${d} Choose another model in Settings.`;
    if (status === 429) return `${name} says too many requests or the limit is reached${d} Wait a minute and try again.`;
    if (status >= 500) return `${name} had a problem (${status}). Try again in a minute.`;
    return `${name} could not answer${status ? " (" + status + ")" : ""}${d}`;
  }

  function ollamaWebHelp(origin) {
    return (
      "A web page can only reach Ollama if Ollama allows this site. Set the environment variable " +
      `OLLAMA_ORIGINS to ${origin || "this site's address"} and restart Ollama (see Ollama's FAQ). ` +
      "Safari does not allow it at all. The desktop app needs none of this."
    );
  }

  /* Requests for a provider's list of models. */
  function modelListRequest(provider, opts) {
    const key = (opts && opts.key) || "";
    switch (provider) {
      case "openai":
      case "chatgpt":
        return { url: "https://api.openai.com/v1/models", method: "GET", headers: { Authorization: "Bearer " + key } };
      case "anthropic":
        return {
          url: "https://api.anthropic.com/v1/models?limit=100",
          method: "GET",
          headers: { "x-api-key": key, "anthropic-version": ANTHROPIC_VERSION, "anthropic-dangerous-direct-browser-access": "true" },
        };
      case "google":
        return { url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", method: "GET", headers: { "x-goog-api-key": key } };
      case "openrouter":
        return { url: "https://openrouter.ai/api/v1/models", method: "GET", headers: key ? { Authorization: "Bearer " + key } : {} };
      case "ollama":
        return { url: ollamaBase(opts && opts.base) + "/api/tags", method: "GET", headers: {} };
      default:
        throw new Error("Unknown AI provider: " + provider);
    }
  }

  /* Turn a model list reply into [{ id, label, free }], text models only where we can tell. */
  function readModelList(provider, data) {
    const out = [];
    if (!data) return out;
    switch (provider) {
      case "openai":
        for (const m of data.data || []) {
          if (/^(gpt|o\d|chatgpt)/i.test(m.id) && !/(audio|realtime|tts|transcribe|image|search|embedding|moderation)/i.test(m.id)) out.push({ id: m.id, label: m.id });
        }
        break;
      case "chatgpt":
        // Sign in with ChatGPT: keep entries with visibility "list"; use slug and display_name.
        for (const m of data.models || data.data || []) {
          if (m.visibility && m.visibility !== "list") continue;
          const id = m.slug || m.id;
          if (id) out.push({ id, label: m.display_name || id });
        }
        break;
      case "anthropic":
        for (const m of data.data || []) out.push({ id: m.id, label: m.display_name || m.id });
        break;
      case "google":
        for (const m of data.models || []) {
          if (!(m.supportedGenerationMethods || []).includes("generateContent")) continue;
          const id = String(m.name || "").replace(/^models\//, "");
          if (/gemini/i.test(id) && !/(embedding|image|tts|audio|live)/i.test(id)) out.push({ id, label: m.displayName || id });
        }
        break;
      case "openrouter":
        for (const m of data.data || []) {
          const p = m.pricing || {};
          const free = /:free$/.test(m.id) || m.id === "openrouter/free" || (Number(p.prompt) === 0 && Number(p.completion) === 0);
          const textOut = !m.architecture || !m.architecture.output_modalities || m.architecture.output_modalities.includes("text");
          if (textOut) out.push({ id: m.id, label: (m.name || m.id) + (free ? " (free)" : ""), free });
        }
        out.sort((a, b) => Number(b.free) - Number(a.free) || a.label.localeCompare(b.label));
        break;
      case "ollama":
        for (const m of data.models || []) out.push({ id: m.name || m.model, label: m.name || m.model });
        break;
    }
    return out;
  }

  function hostAllowed(url) {
    try {
      const u = new URL(url);
      if (u.protocol !== "https:" && !(u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"))) return false;
      return ALLOWED_HOSTS.includes(u.hostname);
    } catch (e) {
      return false;
    }
  }

  // ------------------------------------------------------------- PKCE (sign-in)
  function base64url(bytes) {
    let s = "";
    const arr = new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
    const b64 = typeof btoa === "function" ? btoa(s) : Buffer.from(s, "binary").toString("base64");
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function randomString(bytes) {
    const arr = new Uint8Array(bytes || 32);
    globalThis.crypto.getRandomValues(arr);
    return base64url(arr);
  }

  async function pkceChallenge(verifier) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    return base64url(digest);
  }

  function openRouterAuthUrl(callbackUrl, challenge, state) {
    const q = new URLSearchParams({ callback_url: callbackUrl, code_challenge: challenge, code_challenge_method: "S256" });
    if (state) q.set("state", state);
    return "https://openrouter.ai/auth?" + q.toString();
  }

  function openRouterKeyExchange(code, verifier) {
    return {
      url: "https://openrouter.ai/api/v1/auth/keys",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
    };
  }

  /* A label for what a mode sends where, for the Ask panel and the record. */
  function connectionLabel(conn) {
    if (!conn || conn.mode === "paste" || !conn.mode) return "";
    const p = PROVIDERS[conn.provider];
    const model = conn.model || defaultModel(conn.provider);
    return p ? `${p.name.replace(/ \(.*\)$/, "")}${model ? ", " + model : ""}` : "";
  }

  return {
    MODES,
    CHAT_APPS,
    PROVIDERS,
    API_PROVIDERS,
    SIGNIN_PROVIDERS,
    ALLOWED_HOSTS,
    ANTHROPIC_VERSION,
    MAX_OUTPUT_TOKENS,
    defaultModel,
    chatApp,
    chatLink,
    chatAppName,
    buildRequest,
    readResponse,
    streamResponse, readOpenAiSse,
    errorText,
    ollamaBase,
    ollamaWebHelp,
    modelListRequest,
    readModelList,
    hostAllowed,
    randomString,
    pkceChallenge,
    openRouterAuthUrl,
    openRouterKeyExchange,
    connectionLabel,
  };
});
