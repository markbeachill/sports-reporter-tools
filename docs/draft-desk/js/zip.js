/* Individual draft files and legacy fixtures. Full backups now use archive.js.
   Draft Desk zip files (0.18.0), after ChordMusic's src/zip.js: a small writer and reader with
   no library, for backups (.zip) and one-draft files (.draftdesk, a zip inside). The writer
   stores files without compressing them, so it is synchronous and can run as the window
   closes; the reader also opens compressed (deflate) zips, with the browser's own
   DecompressionStream, so a backup that someone has re-zipped still opens. Plain zip files:
   both open in Windows Explorer and macOS Finder.

   Backup layout (backup()):
     draft-desk-backup.json                 everything, as before 0.18.0 (what Restore reads)
     README.txt                             what the files are
     drafts/<n> <title>/draft.md            each draft's text now
     drafts/<n> <title>/versions/v0.md …    its versions
     drafts/<n> <title>/ai-use-record.md    its AI-use record
   One-draft file (draftFile()): the text only, no versions, requests or replies:
     draft-desk-draft.json                  { format, version, title, text, level }
     draft.md                               the text, readable anywhere
   Pure: tested in Node (src/draft-desk/test-core.mjs). */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskZip = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DRAFT_FORMAT = "draft-desk-draft";
  const BACKUP_JSON = "draft-desk-backup.json";

  let CRC_TABLE = null;
  function crc32(bytes) {
    if (!CRC_TABLE) {
      CRC_TABLE = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        CRC_TABLE[n] = c >>> 0;
      }
    }
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function dosTime(date) {
    const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    const day = (Math.max(0, date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    return { time, day };
  }

  /* entries: [{ name: "folder/file.txt", data: string | Uint8Array }] -> the zip as bytes. */
  function writeZip(entries, date = new Date()) {
    if (entries.length >= 65535) throw Error("Use the ZIP64 backup writer for this collection.");
    const enc = new TextEncoder();
    const { time, day } = dosTime(date);
    const parts = [];
    const central = [];
    let offset = 0;
    const head = (sig, n) => { const b = new Uint8Array(n); const v = new DataView(b.buffer); v.setUint32(0, sig, true); return { b, v }; };
    for (const e of entries) {
      const name = enc.encode(String(e.name).replace(/\\/g, "/"));
      const data = typeof e.data === "string" ? enc.encode(e.data) : e.data;
      const crc = crc32(data);
      const { b: local, v: l } = head(0x04034b50, 30);
      l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true); l.setUint16(8, 0, true);
      l.setUint16(10, time, true); l.setUint16(12, day, true); l.setUint32(14, crc, true);
      l.setUint32(18, data.length, true); l.setUint32(22, data.length, true); l.setUint16(26, name.length, true);
      parts.push(local, name, data);
      const { b: cd, v: c } = head(0x02014b50, 46);
      c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, time, true); c.setUint16(14, day, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
      c.setUint32(42, offset, true);
      central.push(cd, name);
      offset += 30 + name.length + data.length;
    }
    let cdSize = 0;
    for (const c of central) { parts.push(c); cdSize += c.length; }
    const { b: end, v: z } = head(0x06054b50, 22);
    z.setUint16(8, entries.length, true); z.setUint16(10, entries.length, true);
    z.setUint32(12, cdSize, true); z.setUint32(16, offset, true);
    parts.push(end);
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  /* bytes (Uint8Array or ArrayBuffer) -> Map of name -> Uint8Array. Throws a plain message
     when the file is not a zip Draft Desk can read. `only` (optional) limits which names are
     read. */
  async function readZip(input, only) {
    const lib = typeof module==="object" && module.exports ? require("../vendor/zip.min.js") : globalThis.zip;
    const reader = new lib.ZipReader(new lib.BlobReader(new Blob([input])),{useWebWorkers:false});
    const out = new Map();
    try {
      for await (const entry of reader.getEntriesGenerator()) {
        if (entry.directory || (only && !only(entry.filename))) continue;
        if (out.has(entry.filename)) throw Error("Duplicate ZIP entry.");
        out.set(entry.filename,await entry.getData(new lib.Uint8ArrayWriter(),{checkSignature:true}));
      }
      return out;
    } finally { await reader.close(); }
  }

  const text = (bytes) => new TextDecoder().decode(bytes);

  /* A name that is safe as a folder or file name on Windows, macOS and Linux. */
  function safeName(s, fallback = "Untitled draft") {
    const n = String(s || "").replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 60);
    return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n) || !n ? fallback : n;
  }

  /* The backup as zip entries. recordFor(piece) gives each draft's AI-use record (Markdown). */
  function backupEntries(state, recordFor, date = new Date()) {
    const entries = [{ name: BACKUP_JSON, data: JSON.stringify(state, null, 2) }];
    entries.push({ name: "README.txt", data: [
      "Sports Reporter backup, " + date.toISOString().slice(0, 10) + ".",
      "",
      "To put these drafts back into Sports Reporter, choose Restore a backup on the Drafts page and",
      "choose this .zip file (not a file inside it).",
      "",
      BACKUP_JSON + " holds everything: every draft, its versions, requests and feedback.",
      "The drafts folder has a readable copy of each draft: its text now (draft.md), its versions",
      "and its AI-use record. Changing those copies does not change the backup.",
      "",
    ].join("\r\n") });
    const used = new Set();
    (state.pieces || []).forEach((p, i) => {
      let folder = `drafts/${String(i + 1).padStart(2, "0")} ${safeName(p.title)}`;
      while (used.has(folder.toLowerCase())) folder += " (2)";
      used.add(folder.toLowerCase());
      entries.push({ name: folder + "/draft.md", data: String(p.text || "") });
      for (const s of p.steps || []) if (s && s.type === "snapshot" && typeof s.v === "number") entries.push({ name: `${folder}/versions/v${s.v}.md`, data: String(s.text || "") });
      if (recordFor) {
        try { entries.push({ name: folder + "/ai-use-record.md", data: recordFor(p) }); } catch (e) { /* left out */ }
      }
    });
    return entries;
  }

  function backupZip(state, recordFor, date = new Date()) {
    return writeZip(backupEntries(state, recordFor, date), date);
  }

  /* A backup file's bytes (.zip or .json) -> the backup object, or a plain error. */
  async function readBackup(bytes, fileName) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const isZip = u8.length > 3 && u8[0] === 0x50 && u8[1] === 0x4b;
    let data;
    if (isZip) {
      const files = await readZip(u8, (n) => n === BACKUP_JSON || n === "draft-desk-draft.json");
      if (files.has("draft-desk-draft.json") && !files.has(BACKUP_JSON)) throw new Error("That is a single draft, not a backup. Open it with Open a file.");
      if (!files.has(BACKUP_JSON)) throw new Error("That zip file is not a Sports Reporter backup.");
      data = JSON.parse(text(files.get(BACKUP_JSON)));
    } else {
      try { data = JSON.parse(text(u8)); } catch (e) { throw new Error(`${fileName || "That file"} is not a Sports Reporter backup.`); }
    }
    if (!data || !Array.isArray(data.pieces)) throw new Error("not a Sports Reporter backup");
    return data;
  }

  /* One draft, text only: no versions, requests or replies. */
  function draftFile(piece, date = new Date()) {
    const title = String(piece.title || "Untitled draft");
    const body = String(piece.text || "");
    const level = piece.options && piece.options.level ? String(piece.options.level) : "";
    return writeZip([
      { name: "draft-desk-draft.json", data: JSON.stringify({ format: DRAFT_FORMAT, version: 1, title, text: body, level, saved: date.toISOString() }, null, 2) },
      { name: "draft.md", data: body },
    ], date);
  }

  /* A .draftdesk file's bytes -> { title, text, level }, or a plain error. */
  async function readDraftFile(bytes) {
    const files = await readZip(bytes, (n) => n === "draft-desk-draft.json" || n === BACKUP_JSON);
    if (files.has(BACKUP_JSON) && !files.has("draft-desk-draft.json")) throw new Error("That is a backup of all your drafts. Use Restore a backup on the Drafts page.");
    if (!files.has("draft-desk-draft.json")) throw new Error("That is not a Sports Reporter draft file.");
    let d;
    try { d = JSON.parse(text(files.get("draft-desk-draft.json"))); } catch (e) { throw new Error("That draft file is damaged."); }
    if (!d || d.format !== DRAFT_FORMAT || typeof d.text !== "string") throw new Error("That is not a Sports Reporter draft file.");
    return { title: typeof d.title === "string" ? d.title : "", text: d.text, level: typeof d.level === "string" ? d.level : "" };
  }

  return { crc32, writeZip, readZip, safeName, backupEntries, backupZip, readBackup, draftFile, readDraftFile, BACKUP_JSON, DRAFT_FORMAT };
});
