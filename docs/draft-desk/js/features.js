/* Draft Desk: the simple view (Settings > Simple view), after ChordMusic's feature levels.

   One table names every part of the screen that the simple view can hide. Each control in
   app.html that belongs to a row carries data-feature="id" (every tab, every ribbon group
   and the Settings sections). With the simple view on, Draft Desk marks the controls of the
   hidden rows with data-feature-off and the CSS hides them.

   For now the simple view hides nothing: no row is hidden by default (DEFAULT_HIDDEN is
   empty). It is the frame for a later step, where a parent or teacher chooses what a
   student sees and can lock it, settings included. A row with `keep: true` can never be
   hidden, so Draft Desk always has a way to write, save and reach Settings.

   Pure: no DOM. Used by app.js and tested by src/draft-desk/test-ui.mjs. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskFeatures = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const FEATURES = [
    // ── Tabs ──
    { id: "tab-file", where: "Tabs", name: "File tab", keep: true },
    { id: "tab-draft", where: "Tabs", name: "Write tab", keep: true },
    { id: "tab-ask", where: "Tabs", name: "Ask coach tab" },
    { id: "tab-paste", where: "Tabs", name: "Paste reply tab" },
    { id: "tab-feedback", where: "Tabs", name: "Feedback tab" },
    { id: "tab-history", where: "Tabs", name: "Versions tab" },
    { id: "tab-options", where: "Tabs", name: "Options tab" },

    // ── File ──
    { id: "file-drafts", where: "File", name: "Draft: close this draft, repair paragraph breaks", keep: true },
    { id: "file-edit", where: "File", name: "Edit: cut, copy, paste, select all" },
    { id: "file-save", where: "File", name: "Save: save version, download (.md, Word and draft file)", keep: true },
    { id: "file-record", where: "File", name: "Record: AI-use record, analysis report, delete this draft" },
    // ── Draft ──
    { id: "draft-format", where: "Write", name: "Format: bold, italic, headings, lists" },
    { id: "draft-redraft", where: "Write", name: "Edit: edit in focus, read aloud" },
    // ── Ask tutor ──
    { id: "ask-extras", where: "Ask coach", name: "Extras for a request: short summary, earlier summary, paragraph numbers" },
    // ── Drafts page ──
    { id: "drafts-backup", where: "Drafts page", name: "Back up all drafts, restore a backup" },
    { id: "draft-screen", where: "Write", name: "Display: font, size, line spacing, width" },
    // ── Versions ──
    { id: "history-versions", where: "Versions", name: "Versions: save, compare (and save a comparison as a web page), go back" },
    { id: "history-history", where: "Versions", name: "History: show history, view or download the AI-use record, analysis report" },
    // ── Settings ──
    { id: "set-ai", where: "Settings", name: "How to use AI" },
    { id: "set-read", where: "Settings", name: "Read aloud: voice, speed, downloading a voice" },
    { id: "set-screen", where: "Settings", name: "Screen: light or dark, plain text or Word-like writing area" },
    { id: "set-defaults", where: "Settings", name: "Defaults for every draft" },
    { id: "set-backup", where: "Settings", name: "Storage and backup: room used, automatic backup to a folder (desktop app)" },
    { id: "set-word", where: "Settings", name: "Word and clipboard" },
    { id: "set-diag", where: "Settings", name: "Connection diagnostics" },
  ];
  const IDS = new Set(FEATURES.map((f) => f.id));
  // Nothing is hidden until a parent or teacher chooses (a later step).
  const DEFAULT_HIDDEN = [];

  function clean(simple) {
    const s = simple && typeof simple === "object" ? simple : {};
    const hide = Array.isArray(s.hide) ? s.hide : DEFAULT_HIDDEN;
    return {
      on: s.on === true,
      hide: [...new Set(hide)].filter((id) => IDS.has(id) && !FEATURES.find((f) => f.id === id).keep),
    };
  }

  // The rows to hide now: none unless the simple view is on.
  function hidden(simple) {
    const s = clean(simple);
    return new Set(s.on ? s.hide : []);
  }

  return { FEATURES, DEFAULT_HIDDEN, clean, hidden };
});
