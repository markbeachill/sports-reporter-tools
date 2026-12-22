/* Draft Desk revision anchors. A working copy belongs to one occurrence.
   If an outside edit touches its source, keep the copy for manual recovery. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DraftDeskRevisions = factory();
})(globalThis, function () {
  "use strict";
  function initialise(piece, paragraphs) {
    if (Array.isArray(piece.revisions)) return piece.revisions;
    const old = piece.rewrite || {};
    const copies = old.copies || {};
    const statuses = old.status || {};
    const entries = [];
    for (const text of new Set([...Object.keys(copies), ...Object.keys(statuses)])) {
      const matches = paragraphs.filter(p => p.text === text);
      const status = Object.hasOwn(statuses, text) ? statuses[text] : "open";
      const entry = { text, start: matches.length === 1 ? matches[0].start : -1, status };
      if (Object.hasOwn(copies, text)) entry.copy = copies[text];
      if (entry.copy !== undefined && old.since && Object.hasOwn(old.since, text) && old.since[text] !== text) {
        // The 0.20 editor relocated this copy after a draft change. Keep both
        // sources until its owner has compared them and chosen a destination.
        entry.previous = old.since[text];
        entry.start = -1;
      }
      entries.push(entry);
    }
    piece.revisions = entries;
    delete piece.rewrite;
    return entries;
  }

  function shift(entries, from, to, length) {
    for (const e of entries) {
      if (e.start < 0) continue;
      if (e.start >= to) e.start += length - (to - from);
      else if (e.start + e.text.length > from) e.start = -1;
    }
  }

  function reconcile(entries, before, after, paragraphs) {
    if (!entries.length || before === after) return;
    let left = 0, a = before.length, b = after.length;
    while (left < a && left < b && before[left] === after[left]) left++;
    while (a > left && b > left && before[a-1] === after[b-1]) { a--; b--; }
    shift(entries, left, a, b-left);
    for (const e of entries) {
      if (e.start < 0) continue;
      const same = paragraphs.filter(p => p.text === e.text);
      // Inserting or deleting a repeated paragraph can make the diff ambiguous.
      if (!same.some(p => p.start === e.start) ||
          ((same.length > 1 || before.indexOf(e.text) !== before.lastIndexOf(e.text)) &&
           before.split(e.text).length !== after.split(e.text).length)) e.start = -1;
    }
  }

  function unique(text, needle) {
    if (!needle) return -1;
    const at = text.indexOf(needle);
    return at >= 0 && at === text.lastIndexOf(needle) ? at : -1;
  }

  function conflicts(edits) {
    const sorted = edits.slice().sort((a,b) => a.from - b.from);
    return sorted.some((e,i) => i && e.from < sorted[i-1].to);
  }

  const ready = e => !["unsure","skipped","kept"].includes(e.status) && !e.held;
  return { initialise, shift, reconcile, unique, conflicts, ready };
});
