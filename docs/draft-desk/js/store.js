/* Draft Desk storage (0.18.0), after ChordMusic's web player (4.45).
   Everything Draft Desk keeps is one object in memory (`state` in app.js). This file decides
   where it lives:
   - IndexedDB, when the browser has it (the website and the desktop app): one record for the
     settings and the list of drafts ("meta"), one for Recently deleted ("trash") and one per
     draft ("p:<id>") and catalogue row ("i:<id>"). A save writes only changes, so a long
     history does not slow down saving the others, and there is room for far more than the
     5 MB a browser gives localStorage.
   - localStorage under draftDesk.v1, as before 0.18.0, only when IndexedDB is not available
     (some private-browsing windows).
   The first time IndexedDB is used, work saved in draftDesk.v1 is copied across once. The old
   copy is kept until Draft Desk has opened from IndexedDB twice and 30 days have passed.
   Versions, requests and replies are never pruned here: this file has no call that drops them.

   Safety (after ChordMusic's safe-write.js):
   - A save that would leave no text at all where there was text is refused, unless the
     student has just deleted their drafts for good (allowEmpty).
   - Saved work that cannot be read is kept to one side (draftDesk.unreadable), never saved over.
   - If the page closes while a write is still going, the records not yet confirmed are put in
     localStorage (draftDesk.pending) and added at the next start.

   Safety copies (stage 4): a short list of earlier texts of each draft (the last 20), in their
   own IndexedDB store "copies". They are not part of the state, so they never appear in
   backups, the AI-use record, the report or comparisons.

   The pure parts (records, diff, join, wouldWipe, addCopy) are tested in Node
   (src/draft-desk/test-core.mjs). */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskStore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const LEGACY_KEY = "sportsReporter.v1";
  const PENDING_KEY = "sportsReporter.pending";
  const UNREADABLE_KEY = "sportsReporter.unreadable";
  const MOVED_KEY = "sportsReporter.moved";
  const DB_NAME = "sports-reporter";
  const DB_VERSION = 1;
  const KEEP_LEGACY_DAYS = 30;
  const COPIES_KEPT = 20;
  const COPY_EVERY_MS = 5 * 60 * 1000;

  // ------------------------------------------------------------ pure parts
  // Cached catalogue rows are written atomically with their draft. Keep unopened
  // histories as their original JSON, so startup doesn't parse and copy every turn.
  const deferred = new WeakMap();
  const summary = p => deferred.get(p)?.row;
  const encoded = p => deferred.get(p)?.json ?? JSON.stringify(p);
  function decode(json, row) {
    if (!row) return JSON.parse(json);
    const p = {id:row.id,title:row.title,project:row.project};
    deferred.set(p,{json,row});
    Object.defineProperty(p,"toJSON",{configurable:true,value:()=>JSON.parse(json)});
    return p;
  }
  function activate(p) {
    const data = deferred.get(p);
    if (data) {
      const full = JSON.parse(data.json);
      if (full.id !== p.id || !Array.isArray(full.steps)) throw Error("Cannot open this draft.");
      deferred.delete(p);
      delete p.toJSON;
      for (const k of Object.keys(p)) delete p[k];
      Object.defineProperties(p,Object.getOwnPropertyDescriptors(full));
    }
    return p;
  }
  function metadata(state) {
    const meta = {};
    for (const k of Object.keys(state)) if (k !== "pieces" && k !== "trash") meta[k] = state[k];
    meta.order = state.pieces.map(p=>p.id);
    return JSON.stringify(meta);
  }
  function putPiece(out,p,catalogue) {
    const json = encoded(p);
    out.set("p:"+p.id,json);
    if (catalogue) out.set("i:"+p.id,JSON.stringify(summary(p) || catalogue(p,json)));
  }
  function records(state,catalogue) {
    const out = new Map();
    out.set("meta", metadata(state));
    out.set("trash", JSON.stringify(state.trash || []));
    for (const p of state.pieces) putPiece(out,p,catalogue);
    return out;
  }

  /* What to write to get from `before` to `after`: { put: [[key, text]], del: [key] }. */
  function diff(before, after) {
    const put = [];
    const del = [];
    for (const [k, v] of after) if (before.get(k) !== v) put.push([k, v]);
    for (const k of before.keys()) if (!after.has(k)) del.push(k);
    return { put, del };
  }

  /* Records back into one state object, or null when there is no "meta" record. Drafts whose
     record is missing are left out; drafts with a record but not in the order go at the end. */
  function join(recs,lazy=false) {
    if (!recs || !recs.has("meta")) return null;
    const meta = JSON.parse(recs.get("meta"));
    const order = Array.isArray(meta.order) ? meta.order : [];
    delete meta.order;
    const pieces = [];
    const seen = new Set();
    for (const id of order) {
      const t = recs.get("p:" + id);
      if (t === undefined || seen.has(id)) continue;
      seen.add(id);
      let row;
      if (lazy && recs.has("p:"+meta.currentPieceId) && id !== meta.currentPieceId && recs.has("i:"+id)) {
        let cached;
        try { cached = JSON.parse(recs.get("i:"+id)); } catch { /* rebuild a damaged catalogue row */ }
        if (cached?.id === id && cached.schema === 2 && cached.length === t.length) row = cached;
      }
      pieces.push(decode(t,row));
    }
    for (const [k, t] of recs) {
      if (!k.startsWith("p:") || seen.has(k.slice(2))) continue;
      seen.add(k.slice(2));
      pieces.push(JSON.parse(t));
    }
    let trash = [];
    try { trash = recs.has("trash") ? JSON.parse(recs.get("trash")) : []; } catch (e) { trash = []; }
    return Object.assign(meta, { pieces, trash: Array.isArray(trash) ? trash : [] });
  }

  /* How much writing the records hold: the text of every draft and every deleted draft. */
  function textSize(recs) {
    let n = 0;
    for (const [k, t] of recs) {
      try {
        if (k.startsWith("p:")) {
          const cached = recs.get("i:"+k.slice(2));
          n += cached ? JSON.parse(cached).chars : String(JSON.parse(t).text || "").length;
        }
        else if (k === "trash") for (const x of JSON.parse(t)) n += String((x && x.piece && x.piece.text) || "").length;
      } catch (e) { /* not counted */ }
    }
    return n;
  }

  /* True when saving `after` over `before` would leave no text where there was some. */
  function wouldWipe(before, after) {
    return textSize(before) > 0 && textSize(after) === 0;
  }

  /* Apply a write ({ put, del }) to a Map of records. */
  function apply(recs, ops) {
    for (const [k, v] of ops.put || []) recs.set(k, v);
    for (const k of ops.del || []) recs.delete(k);
    return recs;
  }

  /* Add a safety copy of a draft's text to its list (newest first), at most one every
     COPY_EVERY_MS and only when the text changed; keeps the last COPIES_KEPT. Returns the new
     list, or null when nothing is added. */
  function addCopy(list, text, now, opts = {}) {
    const every = opts.every === undefined ? COPY_EVERY_MS : opts.every;
    const kept = opts.kept || COPIES_KEPT;
    const copies = Array.isArray(list) ? list.slice() : [];
    const last = copies[0];
    if (typeof text !== "string" || !text.trim()) return null;
    if (last && last.text === text) return null;
    if (last && now - Date.parse(last.time) < every) return null;
    copies.unshift({ time: new Date(now).toISOString(), text });
    return copies.slice(0, kept);
  }

  /* "1.2 MB", "340 KB" */
  function sizeLabel(bytes) {
    if (!(bytes >= 0)) return "";
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
    if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "") + " MB";
    return (bytes / 1024 / 1024 / 1024).toFixed(1).replace(/\.0$/, "") + " GB";
  }

  /* Bytes the records take (UTF-16 in the browser, so about twice their length). */
  function recordBytes(recs) {
    let n = 0;
    for (const [k, v] of recs) n += (k.length + v.length) * 2;
    return n;
  }

  // ------------------------------------------------------------ IndexedDB
  function idbOpen() {
    return new Promise((resolve) => {
      if (typeof indexedDB === "undefined") return resolve(null);
      let req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { return resolve(null); }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("records")) db.createObjectStore("records");
        if (!db.objectStoreNames.contains("copies")) db.createObjectStore("copies");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    });
  }

  function idbAll(db, storeName) {
    return new Promise((resolve, reject) => {
      const out = new Map();
      const tx = db.transaction(storeName, "readonly");
      // Avoid a cursor round trip for every draft and catalogue row.
      const st = tx.objectStore(storeName);
      function batch(range) {
        const keys=st.getAllKeys(range,32);
        const values=st.getAll(range,32);
        values.onsuccess=()=>{
          const ids=keys.result;
          ids.forEach((k,i)=>out.set(String(k),values.result[i]));
          if(ids.length===32)batch(IDBKeyRange.lowerBound(ids[31],true));
        };
      }
      batch();
      tx.oncomplete = () => resolve(out);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("could not read saved work"));
    });
  }

  function idbWrite(db, storeName, ops) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const st = tx.objectStore(storeName);
      try {
        for (const [k, v] of ops.put || []) st.put(v, k);
        for (const k of ops.del || []) st.delete(k);
      } catch (e) {
        tx.abort();
        return reject(e);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("could not save"));
    });
  }

  function idbGet(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }

  // ------------------------------------------------------------ localStorage helpers
  function lsGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, value) {
    try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
  }
  function lsRemove(key) {
    try { localStorage.removeItem(key); } catch (e) { /* nothing */ }
  }

  // ------------------------------------------------------------ the store
  /* Opens the store and reads the saved work.
     Returns { state, kind: "indexeddb" | "local", problem, moved } where state is the saved
     object (not yet tidied by app.js) or null when there is none. */
  async function open({lazy=false}={}) {
    const store = {
      kind: "local",
      db: null,
      written: new Map(), // latest requested state, including unconfirmed changes
      unconfirmed: new Map(), // key -> text or null (delete), written but not yet confirmed
      problem: "",
      moved: false,
      channel: null,
    };
    let db = await idbOpen();
    // A quick check that writing works at all (some private windows open but refuse to write).
    if (db) {
      try { await idbWrite(db, "records", { put: [["probe", "1"]], del: [] }); await idbWrite(db, "records", { put: [], del: ["probe"] }); }
      catch (e) { try { db.close(); } catch (x) { /* nothing */ } db = null; }
    }
    let state = null;
    if (db) {
      store.kind = "indexeddb";
      store.db = db;
      let recs = new Map();
      try { recs = await idbAll(db, "records"); }
      catch (e) { store.problem = "Saved work could not be read in this browser."; }
      // Records a closing window could not confirm.
      const pending = lsGet(PENDING_KEY);
      if (pending) {
        try {
          const ops = JSON.parse(pending);
          apply(recs, ops);
          // A failed recovery must be retried even if the draft stays unchanged.
          remember(store, ops);
          await idbWrite(db, "records", ops);
          store.unconfirmed.clear();
          lsRemove(PENDING_KEY);
        } catch (e) { /* tried again next time */ }
      }
      try { state = join(recs,lazy); }
      catch (e) {
        store.problem = "Saved work could not be read in this browser. A copy of it has been kept to one side.";
        keepUnreadable(JSON.stringify([...recs]));
        recs = new Map();
      }
      store.written = recs;
      if (!state && !store.problem) {
        // The first time: copy draftDesk.v1 across.
        const raw = lsGet(LEGACY_KEY);
        if (raw) {
          try {
            state = JSON.parse(raw);
            store.moved = true;
          } catch (e) {
            store.problem = "Saved work could not be read in this browser. A copy of it has been kept to one side.";
            keepUnreadable(raw);
          }
        }
      } else if (state) {
        tidyLegacy();
      }
    } else {
      const raw = lsGet(LEGACY_KEY);
      if (raw) {
        try { state = JSON.parse(raw); }
        catch (e) {
          store.problem = "Saved work could not be read in this browser. A copy of it has been kept to one side.";
          keepUnreadable(raw);
        }
      }
      store.written = state ? records(state) : new Map();
      store.legacyText = raw || "";
    }
    try {
      if (typeof BroadcastChannel !== "undefined") store.channel = new BroadcastChannel("sports-reporter");
    } catch (e) { store.channel = null; }
    return { store, state };
  }

  function keepUnreadable(text) {
    if (lsGet(UNREADABLE_KEY)) return;
    lsSet(UNREADABLE_KEY, JSON.stringify({ time: new Date().toISOString(), text }));
  }

  /* After a move, keep draftDesk.v1 until two opens from IndexedDB and 30 days. */
  function tidyLegacy() {
    const raw = lsGet(MOVED_KEY);
    if (!raw) return;
    let m;
    try { m = JSON.parse(raw); } catch (e) { m = null; }
    if (!m || !m.time) return;
    m.opens = (Number(m.opens) || 0) + 1;
    const old = Date.now() - Date.parse(m.time) > KEEP_LEGACY_DAYS * 864e5;
    if (m.opens >= 2 && old) {
      lsRemove(LEGACY_KEY);
      lsRemove(MOVED_KEY);
    } else lsSet(MOVED_KEY, JSON.stringify(m));
  }

  /* Save the state. Returns { ok, wrote, refused, error } at once; the IndexedDB write goes on
     in the background and `done` resolves when it is confirmed. */
  function save(store, state, opts = {}) {
    let next, changes;
    const active = opts.current;
    // All changes of membership, trash and migrations go through a full diff.
    // On a normal edit prepare only the current draft and the small UI record.
    const fast = store.kind === "indexeddb" && active && !opts.full &&
      store.list === state.pieces && store.count === state.pieces.length &&
      store.trash === state.trash && store.deleted === state.trash.length &&
      store.written.has("p:"+active.id);
    try {
      if (fast) {
        const patch = new Map([["meta",metadata(state)]]);
        putPiece(patch,active,opts.catalogue);
        changes = {put:[...patch].filter(([k,v])=>store.written.get(k)!==v),del:[]};
        if (!opts.allowEmpty && !active.text && changes.put.some(([k])=>k==="p:"+active.id) &&
            wouldWipe(store.written,apply(new Map(store.written),changes))) return {ok:false,refused:true};
        next = apply(store.written,changes);
      } else {
        next = records(state,opts.catalogue);
        if (!opts.allowEmpty && wouldWipe(store.written,next)) return {ok:false,refused:true};
        changes = diff(store.written,next);
        store.list = state.pieces;
        store.count = state.pieces.length;
        store.trash = state.trash;
        store.deleted = state.trash?.length;
      }
    } catch (e) { return { ok:false,error:e }; }
    if (store.kind === "local") {
      const text = JSON.stringify(state);
      if (text === store.legacyText) return { ok: true, wrote: 0 };
      if (!lsSet(LEGACY_KEY, text)) return { ok: false, error: new Error("storage full") };
      store.legacyText = text;
      store.written = next;
      post(store);
      return { ok: true, wrote: 1, done: Promise.resolve() };
    }
    // Each transaction includes all outstanding keys. A newer edit or deletion
    // supersedes the earlier value, including when the previous write failed.
    remember(store, changes);
    store.written = next;
    if (!store.unconfirmed.size) return { ok: true, wrote: 0, done: Promise.resolve() };
    const ops = outstanding(store);
    store.latestWrite = ops;
    const done = idbWrite(store.db, "records", ops).then(() => {
      // Transactions on this object store run in order. Only the newest batch
      // can confirm everything, even if a value changed and then changed back.
      if (store.latestWrite !== ops) return;
      store.latestWrite = null;
      store.unconfirmed.clear();
      lsRemove(PENDING_KEY);
      post(store);
    });
    return { ok: true, wrote: ops.put.length + ops.del.length, done };
  }

  /* After the first save from a move, note when the move happened. */
  function noteMoved() {
    if (!lsGet(MOVED_KEY)) lsSet(MOVED_KEY, JSON.stringify({ time: new Date().toISOString(), opens: 0 }));
  }

  /* The page is closing: anything not yet confirmed goes to localStorage, which is synchronous. */
  function flushOnClose(store) {
    if (store.kind !== "indexeddb" || !store.unconfirmed.size) return;
    lsSet(PENDING_KEY, JSON.stringify({ ...outstanding(store), time: new Date().toISOString() }));
  }

  function remember(store, ops) {
    for (const [k, v] of ops.put || []) store.unconfirmed.set(k, v);
    for (const k of ops.del || []) store.unconfirmed.set(k, null);
  }

  function outstanding(store) {
    const put = [], del = [];
    for (const [k, v] of store.unconfirmed) (v === null ? del : put).push(v === null ? k : [k, v]);
    return { put, del };
  }

  function post(store) {
    try { if (store.channel) store.channel.postMessage({ saved: Date.now() }); } catch (e) { /* nothing */ }
  }

  /* Calls fn when Draft Desk saves in another tab or window of this browser. */
  function onOtherWindow(store, fn) {
    if (store.channel) store.channel.onmessage = () => fn();
    try {
      window.addEventListener("storage", (e) => { if (e.key === LEGACY_KEY) fn(); });
    } catch (e) { /* nothing */ }
  }

  /* Ask the browser to keep Draft Desk's data (it may say no). Returns true, false or null. */
  async function keep() {
    try {
      if (!navigator.storage || !navigator.storage.persist) return null;
      if (navigator.storage.persisted && (await navigator.storage.persisted())) return true;
      return await navigator.storage.persist();
    } catch (e) { return null; }
  }

  /* { used, quota, kept, drafts } in bytes, as well as the browser can say. */
  async function usage(store) {
    const out = { used: recordBytes(store.written), quota: null, kept: null, kind: store.kind };
    if (store.kind === "local") out.quota = 5 * 1024 * 1024;
    try {
      if (store.kind === "indexeddb" && navigator.storage && navigator.storage.estimate) {
        const e = await navigator.storage.estimate();
        if (e && e.quota) { out.quota = e.quota; out.originUsed = e.usage || 0; }
      }
      if (navigator.storage && navigator.storage.persisted) out.kept = await navigator.storage.persisted();
    } catch (e) { /* not known */ }
    return out;
  }

  // ------------------------------------------------------------ safety copies
  async function copies(store, pieceId) {
    if (store.kind !== "indexeddb") return [];
    try { return (await idbGet(store.db, "copies", pieceId)) || []; } catch (e) { return []; }
  }

  /* Adds a copy of the text when the last one is old enough and different. Resolves true when
     a copy was added. */
  async function maybeCopy(store, pieceId, text, now = Date.now()) {
    if (store.kind !== "indexeddb" || !pieceId) return false;
    // Reading the list costs a little, so look at most once a minute between copies.
    store.copyLook = store.copyLook || {};
    if (store.copyLook[pieceId] && now - store.copyLook[pieceId] < 60 * 1000) return false;
    store.copyLook[pieceId] = now;
    const list = await copies(store, pieceId);
    const next = addCopy(list, text, now);
    if (!next) return false;
    try { await idbWrite(store.db, "copies", { put: [[pieceId, next]], del: [] }); return true; } catch (e) { return false; }
  }

  async function dropCopies(store, pieceId) {
    if (store.kind !== "indexeddb") return;
    try { await idbWrite(store.db, "copies", { put: [], del: [pieceId] }); } catch (e) { /* nothing */ }
  }

  return {
    LEGACY_KEY, PENDING_KEY, UNREADABLE_KEY, COPIES_KEPT, COPY_EVERY_MS,
    summary, encoded, decode, activate, records, diff, join, apply, textSize, wouldWipe, addCopy, sizeLabel, recordBytes,
    open, save, noteMoved, flushOnClose, onOtherWindow, keep, usage, copies, maybeCopy, dropCopies,
  };
});
