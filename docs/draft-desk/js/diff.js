/* Draft Desk word diff: what changed between two versions of a draft. No DOM, so it is
   tested with Node (node src/draft-desk/test-core.mjs). Loaded in the browser as
   window.DraftDeskDiff. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskDiff = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* Words, runs of spaces and line breaks are separate tokens, so line breaks survive. */
  function tokens(text) {
    return String(text || "").replace(/\r\n?/g, "\n").match(/\n|[^\S\n]+|[^\s]+/g) || [];
  }

  /* Myers' O(ND) diff on two token arrays. Returns [{op: "=" | "-" | "+", text}].
     If the texts are so different that the edit distance passes maxD, the result is
     one deletion and one insertion (still correct, just coarse). */
  function diffTokens(a, b, maxD) {
    // Common prefix and suffix first: most edits are small.
    let pre = 0;
    while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
    let suf = 0;
    while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
    const A = a.slice(pre, a.length - suf);
    const B = b.slice(pre, b.length - suf);
    const head = pre ? [{ op: "=", text: a.slice(0, pre).join("") }] : [];
    const tail = suf ? [{ op: "=", text: a.slice(a.length - suf).join("") }] : [];
    const middle = myers(A, B, maxD || 1500);
    return merge(head.concat(middle, tail));
  }

  function myers(a, b, maxD) {
    const n = a.length;
    const m = b.length;
    if (!n && !m) return [];
    if (!n) return [{ op: "+", text: b.join("") }];
    if (!m) return [{ op: "-", text: a.join("") }];
    const max = Math.min(n + m, maxD);
    const offset = max + 1;
    let v = new Int32Array(2 * max + 3);
    const trace = [];
    let found = false;
    for (let d = 0; d <= max && !found; d++) {
      trace.push(v.slice());
      for (let k = -d; k <= d; k += 2) {
        let x;
        if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) x = v[offset + k + 1];
        else x = v[offset + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && a[x] === b[y]) {
          x++;
          y++;
        }
        v[offset + k] = x;
        if (x >= n && y >= m) {
          found = true;
          break;
        }
      }
    }
    if (!found) return [{ op: "-", text: a.join("") }, { op: "+", text: b.join("") }];
    // Walk back through the trace.
    const out = [];
    let x = n;
    let y = m;
    for (let d = trace.length - 1; d >= 0; d--) {
      const vv = trace[d];
      const k = x - y;
      let prevK;
      if (k === -d || (k !== d && vv[offset + k - 1] < vv[offset + k + 1])) prevK = k + 1;
      else prevK = k - 1;
      const prevX = d === 0 ? 0 : vv[offset + prevK];
      const prevY = prevX - prevK;
      while (x > prevX && y > prevY) {
        out.push({ op: "=", text: a[x - 1] });
        x--;
        y--;
      }
      if (d > 0) {
        if (x === prevX) out.push({ op: "+", text: b[y - 1] });
        else out.push({ op: "-", text: a[x - 1] });
      }
      x = prevX;
      y = prevY;
    }
    return out.reverse();
  }

  function merge(parts) {
    const out = [];
    for (const p of parts) {
      if (!p.text) continue;
      const last = out[out.length - 1];
      if (last && last.op === p.op) last.text += p.text;
      else out.push({ op: p.op, text: p.text });
    }
    return out;
  }

  function diffWords(before, after) {
    return diffTokens(tokens(before), tokens(after));
  }

  function countWords(s) {
    const m = String(s || "").match(/[^\s]+/g);
    return m ? m.length : 0;
  }

  /* Words added and removed, for a one-line summary. */
  function diffStats(parts) {
    let added = 0;
    let removed = 0;
    for (const p of parts) {
      if (p.op === "+") added += countWords(p.text);
      else if (p.op === "-") removed += countWords(p.text);
    }
    return { added, removed, same: added === 0 && removed === 0 };
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* HTML for the diff: unchanged text plain, removed text in <del>, added text in <ins>.
     Show it with white-space: pre-wrap so paragraphs keep their breaks. */
  function diffHtml(parts) {
    // Myers often matches just the spaces in a rewritten sentence. Group those
    // changes for display only, preserving the original tokens for counts and export.
    const html = [];
    for (let i = 0; i < parts.length;) {
      if (parts[i].op === "=") {
        html.push(escapeHtml(parts[i++].text));
        continue;
      }
      let removed = "", added = "";
      while (i < parts.length) {
        const { op, text } = parts[i];
        if (op === "=") {
          if (!/^[ \t]+$/.test(text) || i + 1 === parts.length) break;
          removed += text;
          added += text;
        } else if (op === "-") removed += text;
        else added += text;
        i++;
      }
      if (removed) html.push(`<del>${escapeHtml(removed)}</del>`);
      if (removed && added && !/\s$/.test(removed) && !/^\s/.test(added)) html.push(" ");
      if (added) html.push(`<ins>${escapeHtml(added)}</ins>`);
    }
    return html.join("");
  }

  return { tokens, diffWords, diffStats, diffHtml };
});
