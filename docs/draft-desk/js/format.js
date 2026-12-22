/* Draft Desk formatting: pure functions that turn (text, selection) into one change.
   Used by the toolbar, keyboard shortcuts and the right-click menu. No DOM, so it can be
   tested with Node. Loaded in the browser as window.DraftDeskFormat.

   A change is { from, to, insert, selFrom, selTo }: replace text[from..to] with insert,
   then select selFrom..selTo (positions in the new text). */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskFormat = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* Bold (**) or italic (*): wrap the selection, or unwrap it if it is already wrapped. */
  function toggleWrap(text, from, to, marker) {
    const m = marker;
    const n = m.length;
    const sel = text.slice(from, to);
    // Selection includes the markers: **word**
    if (sel.length >= 2 * n && sel.startsWith(m) && sel.endsWith(m) && !(m === "*" && sel.startsWith("**") && !sel.startsWith("***"))) {
      const inner = sel.slice(n, sel.length - n);
      return { from, to, insert: inner, selFrom: from, selTo: from + inner.length };
    }
    // Markers sit just outside the selection: **|word|**
    const before = text.slice(Math.max(0, from - n), from);
    const after = text.slice(to, to + n);
    const outerIsBoldForItalic = m === "*" && text.slice(from - 2, from) === "**" && text.slice(from - 3, from) !== "***";
    if (before === m && after === m && !outerIsBoldForItalic) {
      return { from: from - n, to: to + n, insert: sel, selFrom: from - n, selTo: to - n };
    }
    // Keep surrounding spaces outside the markers: "word " -> "**word** "
    const lead = sel.match(/^\s*/)[0];
    const trail = sel.length > lead.length ? sel.match(/\s*$/)[0] : "";
    const core = sel.slice(lead.length, sel.length - trail.length);
    const insert = lead + m + core + m + trail;
    const start = from + lead.length + n;
    return { from, to, insert, selFrom: start, selTo: start + core.length };
  }

  function lineRange(text, from, to) {
    const start = text.lastIndexOf("\n", from - 1) + 1;
    let end = text.indexOf("\n", to > from && text[to - 1] === "\n" ? to - 1 : to);
    if (end === -1) end = text.length;
    return { start, end };
  }

  const PREFIX_RE = /^(\s*)(#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)?/;

  /* Headings, lists and quotes work on whole lines. Applying the same kind again removes it. */
  function toggleLines(text, from, to, kind) {
    const { start, end } = lineRange(text, from, to);
    const lines = text.slice(start, end).split("\n");
    const want = {
      h1: () => "# ",
      h2: () => "## ",
      h3: () => "### ",
      bullet: () => "- ",
      number: (i) => `${i + 1}. `,
      quote: () => "> ",
    }[kind];
    if (!want) throw new Error("Unknown line format " + kind);
    const has = (line) => {
      const p = (line.match(PREFIX_RE)[2] || "");
      if (kind === "number") return /^\d+[.)]\s+$/.test(p);
      if (kind === "bullet") return /^[-*+]\s+$/.test(p);
      if (kind === "quote") return /^>\s?$/.test(p);
      return p.trim() === want(0).trim();
    };
    const nonEmpty = lines.filter((l) => l.trim());
    const removing = nonEmpty.length > 0 && nonEmpty.every(has);
    let counter = 0;
    const out = lines.map((line) => {
      const mm = line.match(PREFIX_RE);
      const indent = mm[1];
      const rest = line.slice(mm[0].length);
      if (removing) return indent + rest;
      if (!line.trim() && lines.length > 1) return line;
      return indent + want(counter++) + rest;
    });
    const insert = out.join("\n");
    // With no selection, leave the cursor at the end of the line rather than selecting it.
    const selFrom = from === to ? start + insert.length : start;
    return { from: start, to: end, insert, selFrom, selTo: start + insert.length };
  }

  /* Plain text with Markdown marks removed, for "Clear formatting". */
  function clearFormatting(text, from, to) {
    const { start, end } = from === to ? lineRange(text, from, to) : { start: from, end: to };
    const insert = text
      .slice(start, end)
      .split("\n")
      .map((l) => l.replace(PREFIX_RE, "$1"))
      .join("\n")
      .replace(/(\*\*|__)(.+?)\1/g, "$2")
      .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1$2");
    const selFrom = from === to ? start + insert.length : start;
    return { from: start, to: end, insert, selFrom, selTo: start + insert.length };
  }

  function apply(text, change) {
    return text.slice(0, change.from) + change.insert + text.slice(change.to);
  }

  return { toggleWrap, toggleLines, clearFormatting, apply };
});
