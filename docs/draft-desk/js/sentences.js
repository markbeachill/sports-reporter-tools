/* Draft Desk review logic: sentence numbering, reading a sentence review reply, matching it
   back to the student's sentences, and finding text again in the draft. No DOM, so it is
   tested with Node (node src/draft-desk/test-core.mjs). Loaded in the browser as
   window.DraftDeskSentences. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskSentences = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Words ending in a full stop that do not end a sentence.
  const ABBREVIATIONS = new Set(
    "mr mrs ms dr prof st jr sr e.g i.e etc al vs cf fig figs no nos p pp vol vols ed eds inc ltd co approx ch para paras c ca n.d".split(" ")
  );
  const OPENERS = /[\p{Lu}\d"“‘'([]/u;
  const CLOSERS = /["'”’)\]*_]/;
  const LINE_PREFIX = /^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+|\[\^[^\]\s]+\]:\s*)*/;
  // A line of a Markdown table: not sentences (a table is read as a whole by the tutor).
  const TABLE_LINE = /^\s*\|.*\|\s*$/;
  // A picture from a Word file, as Draft Desk keeps it: a line of its own, "[picture]" or "[picture: …]".
  const PICTURE_LINE = /^\s*\[picture(?::[^\]\n]*)?\]\s*$/;
  // A footnote mark straight after the end of a sentence: "… shows.[^1] Next".
  const NOTE_AFTER = /^\[\^[^\]\s]+\]/;

  function endsWithAbbreviation(fragment) {
    const tok = fragment.trim().split(/\s+/).pop().replace(/^[("'“‘[]+/, "").toLowerCase();
    const bare = tok.replace(/\.$/, "");
    if (ABBREVIATIONS.has(bare)) return true;
    if (/^\p{L}$/u.test(bare)) return true; // an initial, such as "J."
    if (/^(\p{L}\.)+\p{L}$/u.test(bare)) return true; // "e.g", "U.K"
    return false;
  }

  /* Split text into numbered sentences with their offsets in the text.
     Each line is split on . ! ? followed by a space and a capital, digit or opening quote.
     Headings and list items are units of their own. Table lines are left out; a footnote's text
     ("[^1]: …") is split like any line, and a footnote mark after a full stop stays with its
     sentence. Returns [{n, start, end, text}]. */
  function splitDraftSentences(text) {
    const src = String(text || "");
    const out = [];
    const push = (start, end) => {
      while (start < end && /\s/.test(src[start])) start++;
      while (end > start && /\s/.test(src[end - 1])) end--;
      const prev=out.at(-1);
      if (prev && !src.slice(prev.end,start).includes("\n") && /^\([^()\n]*\b(?:19|20)\d{2}[a-z]?\b[^()\n]*\)[.,;]?$/.test(src.slice(start,end))) {
        prev.end=end;
        prev.text=src.slice(prev.start,end);
        return;
      }
      if (end > start && /[\p{L}\d]/u.test(src.slice(start, end))) out.push({ n: out.length + 1, start, end, text: src.slice(start, end) });
    };
    const lineRe = /[^\n]+/g;
    let m;
    while ((m = lineRe.exec(src))) {
      const line = m[0];
      const base = m.index;
      if (TABLE_LINE.test(line) || PICTURE_LINE.test(line)) continue;
      let i = LINE_PREFIX.exec(line)[0].length;
      let start = i;
      for (; i < line.length; i++) {
        if (!".!?".includes(line[i])) continue;
        let e = i + 1;
        while (e < line.length && (".!?".includes(line[e]) || CLOSERS.test(line[e]))) e++;
        const note = NOTE_AFTER.exec(line.slice(e));
        if (note) e += note[0].length;
        if (e >= line.length || !/\s/.test(line[e])) continue;
        let nx = e;
        while (nx < line.length && /\s/.test(line[nx])) nx++;
        if (nx >= line.length || !OPENERS.test(line[nx])) continue;
        if (line[i] === "." && endsWithAbbreviation(line.slice(start, i + 1))) continue;
        push(base + start, base + e);
        start = nx;
        i = nx - 1;
      }
      push(base + start, base + line.length);
    }
    return out;
  }

  /* The text the tutor sees: the student's writing with [S1], [S2] ... before each sentence.
     Paragraphs and line breaks are kept. */
  function numberSentences(text, sentences) {
    const src = String(text || "");
    let out = "";
    let at = 0;
    for (const s of sentences) {
      out += src.slice(at, s.start) + `[S${s.n}] `;
      at = s.start;
    }
    return out + src.slice(at);
  }

  // ------------------------------------------------------------------ reading a reply
  const CHAT_UI_LINE = /^(Pasted text\s*\([^)]*\)(\.txt)?|Copy|Copied!?|Edit|Retry|Share|text|plaintext)$/i;
  const LABEL =
    /^(first focus|tool|sentence|original|words?|mistake in context|mistake|problem|type|mistake type|type of mistake|correction only|correction|hint|why|explanation|plain english grammar note|grammar note|note|patterns?|most affects meaning)\s*:\s*(.*)$/i;
  // Label -> field of a mistake. Every WT4 table column has a field.
  const MISTAKE_FIELD = {
    words: "words", word: "words", "mistake in context": "words", mistake: "words", problem: "words",
    type: "type", "mistake type": "type", "type of mistake": "type",
    correction: "correction", "correction only": "correction",
    explanation: "explanation", hint: "explanation", why: "explanation",
    "grammar note": "note", "plain english grammar note": "note", note: "note",
  };
  const BRACKET_HEADER = /^\[S\s?(\d{1,4})\]\s*[:.\-–—]?\s*(.*)$/i;
  const HEADER = /^(?:sentence\s+\[?S?|\[?S)\s?(\d{1,4})\]?\s*(?:[:.)\-–—]\s*(.*))?$/i;

  function cleanLine(line) {
    return String(line)
      .replace(/^\s*(?:>|&gt;)\s?/, "")
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*•+]\s+/, "")
      .replace(/\*\*|__|`/g, "")
      .replace(/^\*(.*)\*$/, "$1")
      .trim();
  }

  function unquote(s) {
    const t = String(s || "").trim();
    const m = /^["“‘'](.*)["”’']$/.exec(t);
    return m ? m[1].trim() : t;
  }

  /* Read a sentence review reply. Tolerant: markers are optional, labels may be bold or
     bulleted, blank lines may come and go. found is false when nothing usable was read. */
  function parseSentenceReview(reply, markers) {
    const startMark = (markers && markers.review_start) || "=== DRAFT DESK SENTENCE REVIEW ===";
    const endMark = (markers && markers.review_end) || "=== END DRAFT DESK SENTENCE REVIEW ===";
    const result = { found: false, hasStart: false, hasEnd: false, tool: "", firstFocus: "", items: [], patterns: [], meaning: "", noMistakes: false, otherLines: [] };
    let cur = null;
    let mistake = null;
    let last = null; // [object, key] that a continuation line extends
    let inPatterns = false;
    const lines = String(reply || "").replace(/\r\n?/g, "\n").split("\n");
    const addMistakeField = (key, value) => {
      if (!cur) {
        result.otherLines.push(`${key}: ${value}`);
        return;
      }
      if (!mistake || mistake[key]) {
        mistake = { words: "", type: "", correction: "", explanation: "", note: "" };
        cur.mistakes.push(mistake);
      }
      mistake[key] = key === "words" || key === "correction" ? unquote(value) : value;
      last = [mistake, key];
    };
    for (const raw of lines) {
      const rawTrim = raw.trim();
      if (rawTrim.includes(startMark)) {
        result.hasStart = true;
        continue;
      }
      if (rawTrim.includes(endMark)) {
        result.hasEnd = true;
        break;
      }
      if (/^```/.test(rawTrim)) continue;
      const line = cleanLine(raw);
      if (!line || CHAT_UI_LINE.test(line)) continue;
      let m;
      if ((m = LABEL.exec(line))) {
        const key = m[1].toLowerCase();
        const value = m[2].trim();
        if (key === "first focus") {
          result.firstFocus = value;
          last = [result, "firstFocus"];
        } else if (key === "tool") {
          result.tool = value;
          last = null;
        } else if (key === "patterns" || key === "pattern") {
          inPatterns = true;
          cur = null;
          mistake = null;
          last = null;
        } else if (key === "most affects meaning") {
          result.meaning = value;
          last = [result, "meaning"];
        } else if (key === "sentence" || key === "original") {
          if (cur) {
            cur.sentence = unquote(value);
            last = [cur, "sentence"];
          } else result.otherLines.push(line);
        } else addMistakeField(MISTAKE_FIELD[key], value);
        continue;
      }
      if ((m = BRACKET_HEADER.exec(line) || HEADER.exec(line))) {
        cur = { n: Number(m[1]), sentence: m[2] ? unquote(m[2]) : "", mistakes: [], notes: [] };
        result.items.push(cur);
        mistake = null;
        inPatterns = false;
        last = m[2] ? [cur, "sentence"] : null;
        continue;
      }
      if (inPatterns && (m = /^(.+?)\s*[:\-–—=]\s*(\d+)\s*$/.exec(line))) {
        result.patterns.push({ type: m[1].trim(), count: Number(m[2]) });
        continue;
      }
      if (/^no (writing )?mistakes( found)?\.?$/i.test(line)) {
        result.noMistakes = true;
        continue;
      }
      if (last) {
        const [obj, key] = last;
        obj[key] = (obj[key] ? obj[key] + " " : "") + line;
      } else if (cur) cur.notes.push(line);
      else if (result.hasStart || result.items.length) result.otherLines.push(line);
    }
    for (const it of result.items) it.mistakes = it.mistakes.filter((x) => x.words || x.type || x.correction || x.explanation || x.note);
    result.found = result.items.some((it) => it.mistakes.length) || (result.noMistakes && result.hasStart);
    return result;
  }

  function looksLikeSentenceReview(reply, markers) {
    const startMark = (markers && markers.review_start) || "=== DRAFT DESK SENTENCE REVIEW ===";
    return String(reply || "").includes(startMark);
  }

  // ------------------------------------------------------------------ matching
  function words(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/\[s\d+\]/g, " ")
      .replace(/[^\p{L}\d'\s]/gu, " ")
      .split(/\s+/)
      .filter(Boolean);
  }

  function similarity(a, b) {
    const wa = words(a);
    const wb = words(b);
    if (!wa.length || !wb.length) return 0;
    const counts = new Map();
    for (const w of wa) counts.set(w, (counts.get(w) || 0) + 1);
    let common = 0;
    for (const w of wb) {
      const c = counts.get(w) || 0;
      if (c > 0) {
        common++;
        counts.set(w, c - 1);
      }
    }
    return common / Math.max(wa.length, wb.length);
  }

  function sameText(a, b) {
    const norm = (s) => String(s || "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
    return norm(a) === norm(b);
  }

  /* Match the reply's items to the sentences Draft Desk sent. By number first; if the
     tutor's copy of the sentence does not fit that number, by text. Without the sent
     sentences (a reply for a prompt not sent from here), the tutor's own copies are used.
     Returns { cards: [{n, original, start, end, echo, echoDiffers, matchedBy, mistakes, notes}], unmatched: [item] } */
  function matchReview(parsed, sentences) {
    const list = Array.isArray(sentences) ? sentences : [];
    const byN = new Map();
    const unmatched = [];
    for (const item of parsed.items) {
      if (!item.mistakes.length && !item.notes.length) continue;
      let s = list.find((x) => x.n === item.n) || null;
      let matchedBy = s ? "number" : "";
      if (item.sentence && list.length && (!s || similarity(s.text, item.sentence) < 0.5)) {
        let best = null;
        for (const x of list) {
          const score = similarity(x.text, item.sentence);
          if (score >= 0.6 && (!best || score > best.score)) best = { x, score };
        }
        if (best) {
          s = best.x;
          matchedBy = "text";
        } else if (s && similarity(s.text, item.sentence) < 0.3) {
          s = null;
        }
      }
      if (!s && !list.length && item.sentence) {
        s = { n: item.n, start: -1, end: -1, text: item.sentence };
        matchedBy = "copy";
      }
      if (!s) {
        unmatched.push(item);
        continue;
      }
      const existing = byN.get(s.n);
      if (existing) {
        existing.mistakes.push(...item.mistakes);
        existing.notes.push(...item.notes);
        continue;
      }
      byN.set(s.n, {
        n: s.n,
        original: s.text,
        start: s.start,
        end: s.end,
        echo: item.sentence,
        echoDiffers: !!item.sentence && matchedBy !== "copy" && !sameText(item.sentence, s.text),
        matchedBy,
        mistakes: item.mistakes.slice(),
        notes: item.notes.slice(),
      });
    }
    const cards = [...byN.values()].sort((a, b) => a.n - b.n);
    return { cards, unmatched };
  }

  /* Split a sentence into pieces for display, marking where each mistake's words are.
     Returns [{text, mark}] where mark is the 1-based mistake number or 0. */
  function highlightSegments(sentence, mistakes) {
    const text = String(sentence || "");
    const lower = text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
    const ranges = [];
    (mistakes || []).forEach((mk, i) => {
      const w = String(mk.words || "").toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim();
      if (!w) return;
      const isWordChar = (c) => !!c && /[\p{L}\d]/u.test(c);
      // Prefer a whole-word match ("it" should not light up inside "with"), then any match.
      for (const whole of [true, false]) {
        let from = 0;
        let pos;
        while ((pos = lower.indexOf(w, from)) !== -1) {
          const end = pos + w.length;
          const bounded = !(isWordChar(w[0]) && isWordChar(lower[pos - 1])) && !(isWordChar(w[w.length - 1]) && isWordChar(lower[end]));
          if ((!whole || bounded) && !ranges.some((r) => pos < r.end && end > r.start)) {
            ranges.push({ start: pos, end, mark: i + 1 });
            return;
          }
          from = pos + 1;
        }
      }
    });
    ranges.sort((a, b) => a.start - b.start);
    const out = [];
    let at = 0;
    for (const r of ranges) {
      if (r.start > at) out.push({ text: text.slice(at, r.start), mark: 0 });
      out.push({ text: text.slice(r.start, r.end), mark: r.mark });
      at = r.end;
    }
    if (at < text.length) out.push({ text: text.slice(at), mark: 0 });
    return out;
  }

  /* Find text in the draft again: the occurrence of any candidate nearest to where it was.
     Returns {from, to, text} or null. */
  function locateText(draft, candidates, expected) {
    const src = String(draft || "");
    let best = null;
    for (const c of candidates || []) {
      const t = String(c || "");
      if (!t.trim()) continue;
      let pos = src.indexOf(t);
      while (pos !== -1) {
        const dist = Math.abs(pos - (Number(expected) || 0));
        if (!best || dist < best.dist) best = { from: pos, to: pos + t.length, text: t, dist };
        pos = src.indexOf(t, pos + 1);
      }
    }
    return best ? { from: best.from, to: best.to, text: best.text } : null;
  }

  /* Paragraphs for the rewrite-beside view: blocks separated by blank lines, with offsets.
     Headings on their own are left out. Returns [{n, start, end, text}]. */
  function splitParagraphs(text) {
    const src = String(text || "");
    const out = [];
    const re = /[^\n]+(?:\n(?!\s*\n)[^\n]*)*/g;
    let m;
    while ((m = re.exec(src))) {
      let start = m.index;
      let end = start + m[0].length;
      while (start < end && /\s/.test(src[start])) start++;
      while (end > start && /\s/.test(src[end - 1])) end--;
      const t = src.slice(start, end);
      if (!t || /^#{1,6}\s[^\n]*$/.test(t) || !/[\p{L}\d]/u.test(t)) continue;
      out.push({ n: out.length + 1, start, end, text: t });
    }
    return out;
  }

  /* Paragraph numbers for the paragraph_numbers request option: "[P1] " at the start of
     each paragraph (as splitParagraphs finds them, so headings are not numbered). The
     numbers count the paragraphs of the whole text. With a selection [from, to), only that
     part is returned, numbered as in the whole text; a selection that starts inside a
     paragraph gets that paragraph's number at its start. */
  function numberParagraphs(text, from, to) {
    const src = String(text || "");
    const a = typeof from === "number" ? Math.max(0, from) : 0;
    const b = typeof to === "number" ? Math.min(src.length, to) : src.length;
    const marks = [];
    for (const p of splitParagraphs(src)) {
      if (p.start >= a && p.start < b) marks.push({ at: p.start, n: p.n });
      else if (p.start < a && p.end > a) {
        let at = a;
        while (at < b && /\s/.test(src[at])) at++;
        if (at < b) marks.push({ at, n: p.n });
      }
    }
    let out = "";
    let pos = a;
    for (const m of marks.sort((x, y) => x.at - y.at)) {
      out += src.slice(pos, m.at) + `[P${m.n}] `;
      pos = m.at;
    }
    return out + src.slice(pos, b);
  }

  /* The paragraph around [from, to) in text: the block between blank lines.
     Returns {start, end, before, after}. */
  function paragraphAround(text, from, to) {
    const src = String(text || "");
    let start = src.lastIndexOf("\n\n", Math.max(0, from - 1));
    start = start === -1 ? 0 : start + 2;
    let end = src.indexOf("\n\n", to);
    if (end === -1) end = src.length;
    while (start < from && /\s/.test(src[start])) start++;
    return { start, end, before: src.slice(start, from), after: src.slice(to, end).replace(/\s+$/, "") };
  }

  /* Counts of statuses for a progress line. */
  function tally(statuses) {
    const t = { total: 0, open: 0 };
    for (const s of statuses) {
      t.total++;
      const k = s || "open";
      t[k] = (t[k] || 0) + 1;
    }
    return t;
  }


  /* Find a reviewed sentence in the draft as it is now. Exact text first (as locateText);
     if it is not there, the draft's most similar sentence (similarity of at least `min`,
     nearest to `expected` on a tie), so a sentence the student changed in the draft can still
     be shown and replaced. Returns {from, to, text, exact} or null. */
  function findCurrent(draft, candidates, original, expected, min = 0.6) {
    const exact = locateText(draft, candidates, expected);
    if (exact) return Object.assign(exact, { exact: true });
    let best = null;
    for (const s of splitDraftSentences(draft)) {
      const sim = similarity(original, s.text);
      if (sim < min) continue;
      const dist = Math.abs(s.start - (Number(expected) || 0));
      if (!best || sim > best.sim + 1e-9 || (Math.abs(sim - best.sim) < 1e-9 && dist < best.dist)) best = { from: s.start, to: s.end, text: s.text, sim, dist };
    }
    return best ? { from: best.from, to: best.to, text: best.text, exact: false } : null;
  }

  /* The draft paragraph a rewrite most likely belongs to, once the paragraph it started from
     has changed: the most similar paragraph (at least `min`), not one in `taken`. */
  function matchParagraph(oldText, paras, taken, min = 0.5) {
    let best = null;
    for (const p of paras || []) {
      if (taken && taken.has(p.text)) continue;
      const sim = similarity(oldText, p.text);
      if (sim >= min && (!best || sim > best.sim)) best = { para: p, sim };
    }
    return best ? best.para : null;
  }

  /* Which mistakes' words are still in a sentence, as whole words ("stay" is not in "stays"). */
  function mistakesLeft(text, mistakes) {
    const t = String(text || "");
    const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const L = "\\p{L}\\d'’";
    return (mistakes || []).filter((m) => {
      const w = String(m.words || "").trim();
      if (!w) return false;
      const before = /^[\p{L}\d]/u.test(w) ? `(?:^|[^${L}])` : "";
      const after = /[\p{L}\d]$/u.test(w) ? `(?=$|[^${L}])` : "";
      return new RegExp(before + esc(w) + after, "u").test(t);
    });
  }

  return {
    splitDraftSentences,
    numberSentences,
    parseSentenceReview,
    looksLikeSentenceReview,
    matchReview,
    highlightSegments,
    locateText,
    splitParagraphs,
    numberParagraphs,
    paragraphAround,
    similarity,
    tally,
    findCurrent,
    matchParagraph,
    mistakesLeft,
  };
});
