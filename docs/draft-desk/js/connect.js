/* Draft Desk: the "How you use AI" settings and the connection to an AI service.
   Loaded in the browser as window.DraftDeskConnect; app.js creates one with create().

   - Copy and paste (default) needs nothing here but the chosen chat app.
   - Sign in and API key: keys live outside the saved work, so they are never in a backup.
     In a browser they are kept in this browser's storage (draftDesk.keys.v1). In the desktop
     app they are kept by the app itself, encrypted with the system keychain where it can.
   - Every reply is handed back to app.js, which saves it as feedback exactly like a paste. */
(function (root) {
  "use strict";

  const A = root.DraftDeskAI;
  const KEY_STORE = "sportsReporter.keys.v1";
  const OR_PENDING = "sportsReporter.openrouterSignIn";

  function defaults() {
    return { mode: "paste", chatApp: "chatgpt", chatUrl: "", apiProvider: "openai", signinProvider: "openrouter", models: {}, ollamaBase: "" };
  }

  function create(opts) {
    const desktop = root.draftDeskDesktop && root.draftDeskDesktop.ai ? root.draftDeskDesktop.ai : null;
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    const secrets = {}; // name -> value, loaded at start
    const loadedModels = {}; // slot -> [{id,label}]
    let chatgpt = { signedIn: false, plan: false };

    const cfg = () => {
      const s = opts.getSettings();
      for (const [k, v] of Object.entries(defaults())) if (s[k] === undefined) s[k] = v;
      if (!s.models || typeof s.models !== "object") s.models = {};
      return s;
    };

    // ------------------------------------------------------------ secrets
    async function loadSecrets() {
      if (desktop) {
        for (const name of ["key:openai", "key:anthropic", "key:google", "key:openrouter", "signin:openrouter"]) {
          try {
            secrets[name] = await desktop.getSecret(name);
          } catch (e) {
            secrets[name] = "";
          }
        }
        try {
          chatgpt = await desktop.chatgptStatus();
        } catch (e) {
          chatgpt = { signedIn: false, plan: false };
        }
        return;
      }
      try {
        Object.assign(secrets, JSON.parse(localStorage.getItem(KEY_STORE) || "{}"));
      } catch (e) {
        /* none saved */
      }
    }

    async function setSecret(name, value) {
      value = String(value || "").trim();
      secrets[name] = value;
      if (desktop) return desktop.setSecret(name, value);
      const all = {};
      for (const [k, v] of Object.entries(secrets)) if (v) all[k] = v;
      try {
        if (Object.keys(all).length) localStorage.setItem(KEY_STORE, JSON.stringify(all));
        else localStorage.removeItem(KEY_STORE);
      } catch (e) {
        /* storage blocked: the key works until the page is closed */
      }
    }

    // ------------------------------------------------------------ current connection
    function slot(mode, provider) {
      return (mode === "signin" ? "signin:" : "") + provider;
    }

    function current() {
      const s = cfg();
      if (s.mode === "signin") return { mode: "signin", provider: s.signinProvider, slot: slot("signin", s.signinProvider) };
      if (s.mode === "apikey") return { mode: "apikey", provider: s.apiProvider, slot: s.apiProvider };
      return { mode: "paste" };
    }

    function modelFor(c) {
      return cfg().models[c.slot] || A.defaultModel(c.provider);
    }

    /* What the Ask panel needs: whether a direct send is possible, and a label. */
    function status() {
      const c = current();
      if (c.mode === "paste") return { mode: "paste", ready: false, appName: A.chatAppName(cfg()), link: A.chatLink(cfg()) };
      const p = A.PROVIDERS[c.provider];
      const model = modelFor(c);
      const out = { mode: c.mode, provider: c.provider, model, name: p ? p.name.replace(/ \(.*\)$/, "") : c.provider, ready: true, problem: "" };
      if (c.mode === "signin" && c.provider === "chatgpt") {
        if (!desktop) Object.assign(out, { ready: false, problem: "Sign in with ChatGPT works in the Sports Reporter desktop app only." });
        else if (!chatgpt.signedIn) Object.assign(out, { ready: false, problem: "Sign in with ChatGPT first, in Settings." });
        else if (!chatgpt.plan) Object.assign(out, { ready: false, problem: "Your ChatGPT sign-in does not allow plan use. Sign in again and allow it, or use an API key." });
      } else if (c.mode === "signin" && !secrets["signin:openrouter"]) {
        Object.assign(out, { ready: false, problem: "Sign in with OpenRouter first, in Settings." });
      } else if (c.mode === "apikey" && !(p && p.noKey) && !secrets["key:" + c.provider]) {
        Object.assign(out, { ready: false, problem: `Add your ${out.name} API key in Settings first.` });
      }
      if (out.ready && !model) Object.assign(out, { ready: false, problem: "Choose a model in Settings first." });
      return out;
    }

    function keyFor(c) {
      if (c.mode === "signin") return c.provider === "openrouter" ? secrets["signin:openrouter"] || "" : "";
      return secrets["key:" + c.provider] || "";
    }

    // ------------------------------------------------------------ transport
    async function rawFetch(req, auth, {signal,progress}={}) {
      if (desktop) {
        const id=signal ? crypto.randomUUID() : "";
        const cancel=()=>desktop.cancel(id);
        signal?.throwIfAborted();
        signal?.addEventListener("abort",cancel);
        try {return await desktop.fetch({url:req.url,method:req.method,headers:req.headers,body:req.body,stream:req.stream||""},auth,id,progress);}
        finally {signal?.removeEventListener("abort",cancel);}
      }
      let res;
      try {
        res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body, signal });
        progress?.({headers:true,status:res.status});
      } catch (e) {
        const local = /localhost|127\.0\.0\.1/.test(req.url);
        return {
          ok: false,
          status: 0,
          data: { error: { message: local ? "Could not reach Ollama. Is it running? " + A.ollamaWebHelp(location.origin) : "Could not connect. Check your internet connection, or that this browser allows the connection." } },
        };
      }
      const text = await res.text();
      let data = text;
      try {
        data = JSON.parse(text);
      } catch (e) {
        /* keep text */
      }
      return { ok: res.ok, status: res.status, data };
    }

    /* Send messages ([{role, content}]) with the current connection. Resolves to
       { text, model, stop, provider } or rejects with a plain message. */
    async function ask(messages, options={}) {
      const st = status();
      if (!st.ready) throw new Error(st.problem || "Choose how you use AI in Settings.");
      const c = current();
      const req = A.buildRequest(c.provider, { model: st.model, messages, key: keyFor(c), base: cfg().ollamaBase });
      const res = await rawFetch(req, c.provider === "chatgpt" ? "chatgpt" : "",options);
      options.signal?.throwIfAborted();
      if (!res.ok) throw new Error(A.errorText(c.provider, res.status, res.data));
      let out;
      if (req.stream === "openai-sse") {
        const d = res.data || {};
        if (d.error) throw new Error(A.errorText(c.provider, 0, { error: { code: d.error, message: d.error } }));
        if (d.status!=="completed") throw Error("ChatGPT stopped before confirming completion. Check History for saved results.");
        if (!String(d.text || "").trim()) throw new Error("ChatGPT answered, but with no text.");
        out = { text: d.text.trim(), model: st.model, stop: d.status === "incomplete" ? "incomplete" : "" };
      } else out = A.readResponse(c.provider, res.data);
      if (c.provider === "chatgpt" && desktop) chatgpt = await desktop.chatgptStatus();
      return Object.assign(out, { provider: c.provider, model: out.model || st.model, mode: c.mode });
    }

    async function loadModels(c) {
      const req = A.modelListRequest(c.provider, { key: keyFor(c), base: cfg().ollamaBase });
      const res = await rawFetch(req, c.provider === "chatgpt" ? "chatgpt" : "");
      if (!res.ok) throw new Error(A.errorText(c.provider, res.status, res.data));
      const list = A.readModelList(c.provider, res.data);
      if (!list.length) throw new Error("No models came back." + (c.provider === "ollama" ? " Download one first, for example: ollama pull llama3.3" : ""));
      loadedModels[c.slot] = list;
      return list;
    }

    // ------------------------------------------------------------ OpenRouter sign-in
    async function openRouterSignIn() {
      if (desktop) {
        const r = await desktop.openRouterSignIn();
        if (!r || !r.ok) throw new Error((r && r.error) || "Sign-in did not finish.");
        secrets["signin:openrouter"] = await desktop.getSecret("signin:openrouter");
        return;
      }
      // Web: go to OpenRouter and come back to this page with ?code=...
      const verifier = A.randomString(48);
      const state = A.randomString(16);
      const challenge = await A.pkceChallenge(verifier);
      sessionStorage.setItem(OR_PENDING, JSON.stringify({ verifier, state }));
      const back = location.origin + location.pathname;
      location.assign(A.openRouterAuthUrl(back, challenge, state));
    }

    /* On page load: finish an OpenRouter sign-in that came back with ?code=. */
    async function finishRedirect() {
      if (desktop) return null;
      const q = new URLSearchParams(location.search);
      const code = q.get("code");
      if (!code) return null;
      let pending = null;
      try {
        pending = JSON.parse(sessionStorage.getItem(OR_PENDING) || "null");
      } catch (e) {
        pending = null;
      }
      sessionStorage.removeItem(OR_PENDING);
      history.replaceState(null, "", location.pathname + location.hash);
      if (!pending) return { ok: false, message: "Sports Reporter was not expecting a sign-in. Try Sign in with OpenRouter again from Settings." };
      if (q.get("state") && q.get("state") !== pending.state) return { ok: false, message: "That sign-in did not match. Try again from Settings." };
      const res = await rawFetch(A.openRouterKeyExchange(code, pending.verifier));
      if (!res.ok || !res.data || !res.data.key) return { ok: false, message: A.errorText("openrouter", res.status, res.data) };
      await setSecret("signin:openrouter", res.data.key);
      const s = cfg();
      s.mode = "signin";
      s.signinProvider = "openrouter";
      opts.save();
      return { ok: true, message: "Signed in with OpenRouter. Sports Reporter will send prompts to OpenRouter and put the replies under Feedback." };
    }

    // ------------------------------------------------------------ settings UI
    function msg(id, text, bad) {
      const el = $(id);
      if (!el) return;
      el.textContent = text || "";
      el.classList.toggle("dd-bad", !!bad);
    }

    function fillModelSelect(sel, c) {
      const p = A.PROVIDERS[c.provider];
      const chosen = modelFor(c);
      const list = (loadedModels[c.slot] || []).slice();
      for (const m of (p && p.models) || []) if (!list.some((x) => x.id === m.id)) list.unshift(m);
      if (chosen && !list.some((x) => x.id === chosen)) list.unshift({ id: chosen, label: chosen });
      sel.innerHTML =
        (list.length ? "" : '<option value="">Load the list, or type a model name</option>') +
        list.map((m) => `<option value="${esc(m.id)}"${m.id === chosen ? " selected" : ""}>${esc(m.label)}</option>`).join("") +
        '<option value="__other">Another model (type its name)…</option>';
    }

    function render() {
      const s = cfg();
      document.querySelectorAll('input[name="dd-ai-mode"]').forEach((r) => (r.checked = r.value === s.mode));
      $("dd-ai-paste").hidden = s.mode !== "paste";
      $("dd-ai-signin").hidden = s.mode !== "signin";
      $("dd-ai-apikey").hidden = s.mode !== "apikey";
      $("dd-ai-safety").hidden = s.mode === "paste";

      // Copy and paste
      $("dd-chat-app").value = A.chatApp(s.chatApp).id;
      $("dd-chat-url-wrap").hidden = s.chatApp !== "custom";
      $("dd-chat-url").value = s.chatUrl || "";

      // Sign in
      document.querySelectorAll('input[name="dd-signin-provider"]').forEach((r) => (r.checked = r.value === s.signinProvider));
      const orIn = !!secrets["signin:openrouter"];
      $("dd-or-state").textContent = orIn ? "Signed in. Sports Reporter has a key tied to your OpenRouter account." : "Not signed in.";
      $("dd-or-signin").hidden = orIn;
      $("dd-or-signout").hidden = !orIn;
      $("dd-or-box").hidden = s.signinProvider !== "openrouter";
      $("dd-cg-box").hidden = s.signinProvider !== "chatgpt";
      if (!desktop) {
        $("dd-cg-state").textContent = "Not available on the website. Sign in with ChatGPT works in the Sports Reporter desktop app, which can receive the sign-in on your own computer.";
        $("dd-cg-signin").hidden = true;
        $("dd-cg-signout").hidden = true;
        $("dd-cg-model-row").hidden = true;
      } else {
        $("dd-cg-state").textContent = chatgpt.signedIn
          ? chatgpt.plan
            ? "Signed in. Prompts use your ChatGPT plan's allowance."
            : "Signed in, but plan use was not allowed. Sign in again and allow it."
          : "Not signed in. Needs ChatGPT Plus or Pro.";
        $("dd-cg-signin").hidden = chatgpt.signedIn && chatgpt.plan;
        $("dd-cg-signout").hidden = !chatgpt.signedIn;
        $("dd-cg-model-row").hidden = !chatgpt.signedIn;
      }
      $("dd-signin-test").hidden = !(s.mode === "signin" && status().ready);
      $("dd-cg-label").textContent = desktop ? "ChatGPT" : "ChatGPT (desktop app only)";
      const signC = { mode: "signin", provider: s.signinProvider, slot: slot("signin", s.signinProvider) };
      fillModelSelect($(s.signinProvider === "chatgpt" ? "dd-cg-model" : "dd-or-model"), signC);

      // API key
      $("dd-api-provider").value = s.apiProvider;
      const p = A.PROVIDERS[s.apiProvider];
      const apiC = { mode: "apikey", provider: s.apiProvider, slot: s.apiProvider };
      $("dd-api-key-row").hidden = !!p.noKey;
      $("dd-ollama-row").hidden = !p.noKey;
      $("dd-api-key").value = secrets["key:" + s.apiProvider] || "";
      $("dd-api-key").type = "password";
      $("dd-api-key-show").textContent = "Show";
      $("dd-api-hint").innerHTML = `${esc(p.keyHint)} <a href="${esc(p.keyUrl)}" target="_blank" rel="noopener">${p.noKey ? "Get Ollama" : "Get a key"}</a>`;
      $("dd-ollama-base").value = s.ollamaBase || "";
      $("dd-ollama-base").placeholder = A.PROVIDERS.ollama.defaultBase;
      $("dd-ollama-web").hidden = !!desktop || !p.noKey;
      $("dd-ollama-web").textContent = A.ollamaWebHelp(location.origin);
      fillModelSelect($("dd-api-model"), apiC);
      $("dd-key-where").textContent = desktop
        ? "Keys are kept by the Sports Reporter app on this computer (encrypted where your system allows), never in backups."
        : "Keys are kept in this browser on this computer only, never in backups. Anyone using this browser could use them: use Forget key on a shared computer.";
    }

    /* "Another model": a text box beside the list (window.prompt does not work in the desktop app). */
    function chooseModel(sel, c) {
      const other = $(sel.id + "-other");
      if (sel.value === "__other") {
        other.hidden = false;
        other.value = modelFor(c);
        other.focus();
        other.select();
        return;
      }
      other.hidden = true;
      if (sel.value) cfg().models[c.slot] = sel.value;
      opts.save();
      render();
      opts.onChange();
    }

    function typedModel(input, c) {
      const v = input.value.trim();
      if (!v) return;
      cfg().models[c.slot] = v;
      input.hidden = true;
      opts.save();
      render();
      opts.onChange();
    }

    function wire() {
      document.querySelectorAll('input[name="dd-ai-mode"]').forEach((r) =>
        r.addEventListener("change", () => {
          cfg().mode = r.value;
          opts.save();
          render();
          opts.onChange();
        })
      );
      $("dd-chat-app").addEventListener("change", (e) => {
        cfg().chatApp = e.target.value;
        opts.save();
        render();
        opts.onChange();
      });
      $("dd-chat-url").addEventListener("input", (e) => {
        cfg().chatUrl = e.target.value.trim();
        opts.save();
        opts.onChange();
      });
      document.querySelectorAll('input[name="dd-signin-provider"]').forEach((r) =>
        r.addEventListener("change", () => {
          cfg().signinProvider = r.value;
          opts.save();
          render();
          opts.onChange();
        })
      );
      $("dd-or-signin").addEventListener("click", async () => {
        msg("dd-signin-msg", desktop ? "Finish signing in in your browser, then come back here." : "Going to OpenRouter…");
        try {
          await openRouterSignIn();
          if (desktop) msg("dd-signin-msg", "Signed in with OpenRouter.");
        } catch (e) {
          msg("dd-signin-msg", e.message, true);
        }
        render();
        opts.onChange();
      });
      $("dd-or-signout").addEventListener("click", async () => {
        await setSecret("signin:openrouter", "");
        msg("dd-signin-msg", "Signed out. To remove Sports Reporter's key completely, delete it in your OpenRouter account under Keys.");
        render();
        opts.onChange();
      });
      $("dd-cg-signin").addEventListener("click", async () => {
        if (!desktop) return;
        msg("dd-signin-msg", "Finish signing in in your browser, then come back here.");
        const r = await desktop.chatgptSignIn();
        chatgpt = r;
        msg("dd-signin-msg", r.ok ? (r.plan ? "Signed in with ChatGPT." : "Signed in, but plan use was not allowed.") : r.error || "Sign-in did not finish.", !r.ok || !r.plan);
        render();
        opts.onChange();
      });
      $("dd-cg-signout").addEventListener("click", async () => {
        if (!desktop) return;
        chatgpt = await desktop.chatgptSignOut();
        msg("dd-signin-msg", "Signed out of ChatGPT.");
        render();
        opts.onChange();
      });
      const signSlot = () => ({ mode: "signin", provider: cfg().signinProvider, slot: slot("signin", cfg().signinProvider) });
      for (const id of ["dd-or-model", "dd-cg-model"]) {
        $(id).addEventListener("change", (e) => chooseModel(e.target, signSlot()));
        $(id + "-other").addEventListener("change", (e) => typedModel(e.target, signSlot()));
      }
      for (const id of ["dd-or-load", "dd-cg-load"]) {
        $(id).addEventListener("click", async () => {
          msg("dd-signin-msg", "Loading the list…");
          try {
            const list = await loadModels(signSlot());
            msg("dd-signin-msg", `${list.length} models loaded.`);
          } catch (e) {
            msg("dd-signin-msg", e.message, true);
          }
          render();
        });
      }

      $("dd-api-provider").addEventListener("change", (e) => {
        cfg().apiProvider = e.target.value;
        msg("dd-api-msg", "");
        opts.save();
        render();
        opts.onChange();
      });
      $("dd-api-key").addEventListener("change", async (e) => {
        await setSecret("key:" + cfg().apiProvider, e.target.value);
        msg("dd-api-msg", e.target.value.trim() ? "Key saved." : "Key removed.");
        opts.onChange();
      });
      $("dd-api-key-show").addEventListener("click", () => {
        const k = $("dd-api-key");
        k.type = k.type === "password" ? "text" : "password";
        $("dd-api-key-show").textContent = k.type === "password" ? "Show" : "Hide";
      });
      $("dd-api-key-forget").addEventListener("click", async () => {
        await setSecret("key:" + cfg().apiProvider, "");
        msg("dd-api-msg", "Key forgotten on this computer.");
        render();
        opts.onChange();
      });
      $("dd-ollama-base").addEventListener("change", (e) => {
        cfg().ollamaBase = e.target.value.trim();
        opts.save();
      });
      const apiSlot = () => ({ mode: "apikey", provider: cfg().apiProvider, slot: cfg().apiProvider });
      $("dd-api-model").addEventListener("change", (e) => chooseModel(e.target, apiSlot()));
      $("dd-api-model-other").addEventListener("change", (e) => typedModel(e.target, apiSlot()));
      $("dd-api-load").addEventListener("click", async () => {
        const k = $("dd-api-key");
        if (k.value.trim() !== (secrets["key:" + cfg().apiProvider] || "")) await setSecret("key:" + cfg().apiProvider, k.value);
        msg("dd-api-msg", "Loading the list…");
        try {
          const list = await loadModels(apiSlot());
          msg("dd-api-msg", `${list.length} models loaded.`);
        } catch (e) {
          msg("dd-api-msg", e.message, true);
        }
        render();
      });
      for (const [btn, out] of [
        ["dd-api-test", "dd-api-msg"],
        ["dd-signin-test", "dd-signin-msg"],
      ]) {
        $(btn).addEventListener("click", async () => {
          const k = $("dd-api-key");
          if (cfg().mode === "apikey" && k.value.trim() !== (secrets["key:" + cfg().apiProvider] || "")) await setSecret("key:" + cfg().apiProvider, k.value);
          msg(out, "Sending a one-line test message…");
          try {
            const r = await ask([{ role: "user", content: "This is a connection test from Sports Reporter. Reply with the single word: ready" }]);
            msg(out, `Connected: ${r.model || "the model"} replied "${r.text.slice(0, 60)}".`);
          } catch (e) {
            msg(out, e.message, true);
          }
        });
      }
    }

    async function start() {
      cfg();
      await loadSecrets();
      wire();
      render();
      return finishRedirect();
    }

    return { start, render, status, ask, current, isDesktop: !!desktop };
  }

  root.DraftDeskConnect = { create, defaults };
})(typeof self !== "undefined" ? self : this);
