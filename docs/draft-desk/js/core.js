/* Draft Desk core logic: no DOM, so it can be tested with Node
   (node src/draft-desk/test-core.mjs). Loaded in the browser as window.DraftDeskCore. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const FILL_IN_RE = /\[\[([A-Z_]+)\]\]/g;
  const LONG_SELECTION_WORDS = 800;

  // Words, not Markdown: table pipes and lines, and footnote marks, are not counted.
  function countWords(text) {
    const m = String(text || "")
      .replace(/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/gm, " ")
      .replace(/\[\^[^\]\s]+\]:?/g, " ")
      .replace(/\[picture(?::[^\]\n]*)?\]/g, " ")
      .replace(/<\/?(?:sup|sub)>/gi, "")
      .replace(/(^|\s)\|(?=\s|$)/g, " ")
      .trim().match(/[^\s]+/g);
    return m ? m.length : 0;
  }

  function formatNumber(n) {
    return Number(n).toLocaleString("en-GB");
  }

  /* Check that a template carries every fill-in line the manifest lists, exactly once,
     and no unknown ones. Returns a list of problems (empty when the template is usable). */
  function checkTemplate(template, fillIns) {
    const problems = [];
    const found = [];
    String(template).replace(FILL_IN_RE, (_m, name) => {
      found.push(name);
      return _m;
    });
    const names = fillIns.map((f) => f.name);
    for (const name of names) {
      const n = found.filter((x) => x === name).length;
      if (n !== 1) problems.push(`[[${name}]] appears ${n} times`);
    }
    for (const name of new Set(found)) {
      if (!names.includes(name)) problems.push(`unknown fill-in [[${name}]]`);
    }
    return problems;
  }

  /* Request options (the manifest's "options"): parts of a template kept only when the
     student switches them on for one request. Whole-line markers:
       <!-- OPTION: name -->  ...  <!-- END OPTION -->
     on is a set, array or object of the names that are on; everything else is off. The
     marker lines are always removed, so with every option off the prompt is the same as
     one built without options. Mirrors apply_options in build_prompt_libraries.py. */
  const OPTION_BLOCK_RE = /^<!-- OPTION: ([a-z_]+) -->\n([\s\S]*?)^<!-- END OPTION -->\n/gm;
  function optionSet(on) {
    if (!on) return new Set();
    if (on instanceof Set) return on;
    if (Array.isArray(on)) return new Set(on);
    return new Set(Object.keys(on).filter((k) => on[k]));
  }
  function applyOptions(template, on) {
    const keep = optionSet(on);
    return String(template).replace(OPTION_BLOCK_RE, (_m, name, body) => (keep.has(name) ? body : ""));
  }

  /* Fill every [[NAME]] in one pass, so text the student wrote is never itself
     treated as a fill-in line, even if it happens to contain [[SOMETHING]].
     options: the request options that are on (see applyOptions); a fill-in that belongs to
     an option that is off needs no value. */
  function fillTemplate(template, values, fillIns, options) {
    const problems = checkTemplate(template, fillIns);
    if (problems.length) throw new Error("This prompt template does not match Sports Reporter: " + problems.join("; "));
    const on = optionSet(options);
    for (const f of fillIns) {
      if (f.option && !on.has(f.option)) continue;
      if (!(f.name in values)) throw new Error(`Sports Reporter has no value for [[${f.name}]]`);
    }
    return applyOptions(template, on).replace(FILL_IN_RE, (_m, name) => {
      const v = String(values[name]);
      return v.replace(/\r\n?/g, "\n");
    });
  }

  const NOT_GIVEN = "not given";

  /* The levels a draft can be written for (Options, and the default in Settings). A draft
     stores the id; "" means "use my default". The prompt gets the label and the line on how
     to pitch the feedback (LEVEL fill-in). `about` is shown to the student; `pitch`, where a
     level has one, is the fuller line sent to the AI in its place. Ages make the school levels clear outside the UK. */
  const LEVELS = [
  {
    "id": "new",
    "label": "New to sports writing",
    "about": "Newsroom words explained the first time they come up."
  },
  {
    "id": "student",
    "label": "Journalism student",
    "about": "Newsroom words used freely, with why each point matters to a reader."
  },
  {
    "id": "reporter",
    "label": "Working reporter",
    "about": "Brief, with no need to explain newsroom words."
  }
];
  const DEFAULT_LEVEL = "student";
  // Names older versions of Draft Desk saved, and the practice drafts' old names.
  const OLD_LEVELS = {};

  /* A level's id from an id, a label or an older saved name; "" if none matches. */
  function levelId(v) {
    const t = String(v || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!t) return "";
    const hit = LEVELS.find((l) => l.id === t || l.label.toLowerCase() === t);
    return hit ? hit.id : OLD_LEVELS[t] || "";
  }

  function levelLabel(v) {
    const id = levelId(v);
    const l = LEVELS.find((x) => x.id === id);
    return l ? l.label : String(v || "").trim();
  }

  /* The LEVEL fill-in: the label and how to pitch the feedback. Text that is not a known
     level is passed on as it is. */
  function levelLine(v) {
    const l = LEVELS.find((x) => x.id === levelId(v));
    return l ? `${l.label}. Pitch the feedback for this level: ${l.pitch || l.about}` : String(v || "");
  }

  /* Turn the student's settings and chosen writing into fill-in values. */
  function buildFillValues(input) {
    const s = input.settings || {};
    const words = countWords(input.text);
    const scope =
      input.scope === "topic" ? "A topic or question for discussion" : input.scope === "whole"
        ? `The whole piece (${formatNumber(words)} words)`
        : `A selected passage (${formatNumber(words)} words) from a longer piece`;
    const ret =
      s.returnMode === "summary"
        ? "A summary of the whole conversation (the writer will type summary at the end)"
        : "Feedback (the writer will copy your feedback reply)";
    const line = (v) => {
      const t = String(v || "").replace(/\s+/g, " ").trim();
      return t || NOT_GIVEN;
    };
    const block = (v, none) => {
      const t = String(v || "").trim();
      return t || none;
    };
    return {
      ENGLISH_VARIETY: line(s.englishVariety || "UK English"),
      LEVEL: line(levelLine(s.level)),
      SUBJECT: line(s.subject),
      TASK_TYPE: line(s.taskType),
      EAL_MODE: s.eal ? "on" : "off",
      FOCUS: line(s.focus),
      SCOPE: scope,
      RETURN_MODE: ret,
      BRIEF: block(s.brief, "None given."),
      PREVIOUS_TEXT: block(input.previousText, "None. This is the first version sent with this tool."),
      STUDENT_TEXT: block(input.text, ""),
      PREVIOUS_SUMMARY: block(input.previousSummary, "None."),
    };
  }

  /* ---------------------------------------------------------------- short summaries
     With the reply_summary option on, the tutor ends each reply with a short summary
     between the manifest's short_summary_start and short_summary_end lines, one field a
     line. Draft Desk keeps it on the feedback step as step.shortSummary (parsed below) and
     may send it with a later request (previous_summary option). The analysis report reads
     the same object. */
  const SHORT_SUMMARY_FIELDS = [
    { key: "tool", label: "Tool" },
    { key: "workedOn", label: "Worked on" },
    { key: "mainPoint", label: "Main point" },
    { key: "where", label: "Where", list: "," },
    { key: "nextStep", label: "Next step" },
    { key: "openPoints", label: "Open points", list: ";" },
    { key: "attempt", label: "Writer's attempt" },
    { key: "unsure", label: "Coach unsure about" },
  ];
  const SHORT_SUMMARY_MAX = 2000;
  const NONE_WORDS = /^(none|none yet|nothing|n\/a|-)\.?$/i;

  function shortSummaryBounds(raw, markers) {
    const start = markers && markers.short_summary_start;
    const end = markers && markers.short_summary_end;
    if (!start) return null;
    const at = raw.lastIndexOf(start);
    if (at === -1) return null;
    const from = at + start.length;
    const stop = end ? raw.indexOf(end, from) : -1;
    return { at, from, to: stop === -1 ? raw.length : stop, after: stop === -1 ? raw.length : stop + end.length };
  }

  /* Read a short summary body (the lines between the markers, or text the student edited).
     Unknown lines are kept in text but not read. Returns null if no field was found. */
  function readShortSummary(body) {
    const text = String(body || "").replace(/\r\n?/g, "\n")
      .split("\n").map((l) => l.replace(/\*\*|__/g, "").replace(/^\s*(?:[-*>]\s+)?/, "").trim()).filter(Boolean)
      .join("\n").slice(0, SHORT_SUMMARY_MAX);
    const out = { text };
    let found = 0;
    for (const f of SHORT_SUMMARY_FIELDS) {
      const re = new RegExp("^" + f.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace("'", "['’]") + "\\s*:\\s*(.*)$", "im");
      const m = re.exec(text);
      const v = m ? m[1].trim() : "";
      if (m) found++;
      if (f.list) out[f.key] = v && !NONE_WORDS.test(v) ? v.split(f.list).map((x) => x.trim()).filter(Boolean) : [];
      else out[f.key] = v;
    }
    return found ? out : null;
  }

  /* The short summary at the end of a reply, or null. If a reply holds more than one (a
     pasted conversation), the last one is read. */
  function parseShortSummary(reply, markers) {
    const raw = String(reply || "").replace(/\r\n?/g, "\n");
    const b = shortSummaryBounds(raw, markers);
    return b ? readShortSummary(raw.slice(b.from, b.to)) : null;
  }

  /* The reply without its short summary (the last one, markers included). */
  function stripShortSummary(reply, markers) {
    const raw = String(reply || "").replace(/\r\n?/g, "\n");
    const b = shortSummaryBounds(raw, markers);
    if (!b) return raw.trim();
    return (raw.slice(0, b.at).replace(/(?:\n\s*(?:```\w*|---)\s*)+$/, "") + "\n" + raw.slice(b.after).replace(/^\s*```\s*/, "")).trim();
  }

  /* The short summary as text to send with a later request (previous_summary option). */
  function shortSummaryText(summary, info = {}) {
    if (!summary) return "";
    const head = [info.toolCode && !/^Tool\s*:/im.test(summary.text) ? `Tool: ${info.toolCode}` : "", info.when ? `From: ${info.when}` : ""].filter(Boolean);
    return head.concat(String(summary.text || "").trim()).filter(Boolean).join("\n");
  }

  /* Gentle length guidance. Returns an array of {level, text}. */
  function sendWarnings({ tool, scope, words }) {
    const out = [];
    if (!words) {
      out.push({
        level: "stop",
        text: scope === "topic" ? "Type a topic or question first." : scope === "selection" ? "Select some of your writing first, or choose Whole piece." : "Your draft is empty.",
      });
      return out;
    }
    if (tool && tool.recommended_scope === "selection" && scope === "whole") {
      out.push({
        level: "warn",
        text: `${tool.code} works best on a short passage. For the whole piece, ST2 Whole-Work Structure Review is designed for it.`,
      });
    }
    if (tool && tool.recommended_scope === "selection" && words > LONG_SELECTION_WORDS) {
      out.push({
        level: "warn",
        text:
          (tool.base_code || tool.code) === "WT4"
            ? `This is ${formatNumber(words)} words. WT4 checks every paragraph, so a long piece makes a very long reply. Free AI plans may cut it off: send a section at a time.`
            : `This is ${formatNumber(words)} words. Free AI plans may cut a long reply off. If that happens, ask it to continue.`,
      });
    }
    if (tool && tool.recommended_scope === "whole" && words < 150) {
      out.push({ level: "info", text: `${tool.code} looks at the structure of a whole piece. It has little to work with in a short passage.` });
    }
    return out;
  }

  /* Recognise the Draft Desk summary shape; anything else is plain feedback. */
  function parseReply(text, markers) {
    const raw = String(text || "").replace(/\r\n?/g, "\n").trim();
    const start = markers && markers.summary_start;
    const end = markers && markers.summary_end;
    if (start && raw.includes(start)) {
      const from = raw.indexOf(start) + start.length;
      const to = end && raw.indexOf(end, from) !== -1 ? raw.indexOf(end, from) : raw.length;
      const body = raw.slice(from, to).trim();
      const tool = /^Tool:\s*(.+)$/m.exec(body);
      return { kind: "summary", body, toolLine: tool ? tool[1].trim() : "" };
    }
    return { kind: "feedback", body: raw, toolLine: "" };
  }

  function normaliseWords(s) {
    return String(s)
      .replace(/\(\d{1,3}\)\s*/g, "") // mistake numbers such as WT4's "(1)"
      .toLowerCase()
      .replace(/[‘’]/g, "'")
      .replace(/[^a-z0-9'\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  }

  function splitSentences(text) {
    return String(text || "")
      .replace(/\r\n?/g, "\n")
      .split(/\n+/)
      .map((line) =>
        line
          .replace(/\*\*|__/g, "")
          .replace(/^\s*(>+|[-*+]|\d+[.)])\s*/, "")
          // labels and sentence numbers from a sentence review reply ("Sentence: ...", "[S3]")
          .replace(/^\s*(Sentence|Original|Words|Hint|Type|Correction|Explanation|Grammar note)\s*:\s*/i, "")
          .replace(/\[S\d+\]\s*/g, "")
      )
      .join("\n")
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function bagOverlap(a, b) {
    const counts = new Map();
    for (const w of a) counts.set(w, (counts.get(w) || 0) + 1);
    let common = 0;
    for (const w of b) {
      const c = counts.get(w) || 0;
      if (c > 0) {
        common++;
        counts.set(w, c - 1);
      }
    }
    return common / Math.max(a.length, b.length);
  }

  /* Flag reply sentences that look like reworded versions of the student's own sentences.
     Exact quotes are fine (tutors quote the text they discuss); near-copies with changes
     suggest the AI rewrote the student's work. This is a heuristic, shown as a gentle note. */
  function rewriteCheck(studentText, replyText, options = {}) {
    const minWords = options.minWords || 7;
    const threshold = options.threshold || 0.6;
    const studentNorm = " " + normaliseWords(studentText).join(" ") + " ";
    const studentSentences = splitSentences(studentText)
      .map((s) => ({ s, w: normaliseWords(s) }))
      .filter((x) => x.w.length >= minWords);
    const matches = [];
    for (const r of splitSentences(replyText)) {
      const rw = normaliseWords(r);
      if (rw.length < minWords) continue;
      if (studentNorm.includes(" " + rw.join(" ") + " ")) continue; // an exact quote
      let best = null;
      for (const st of studentSentences) {
        const score = bagOverlap(st.w, rw);
        if (score >= threshold && (!best || score > best.score)) best = { student: st.s, reply: r, score };
      }
      if (best && best.student.trim() !== r.trim()) matches.push(best);
    }
    return { flagged: matches.length > 0, matches };
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* Lines that AI chat apps add when text is copied out of them, not part of the reply. */
  const CHAT_UI_LINE = /^(Pasted text\s*\([^)]*\)(\.txt)?|Copy|Copied!?|Edit|Retry|Share)$/i;

  function splitTableRow(line) {
    let t = line.trim();
    if (t.startsWith("|")) t = t.slice(1);
    if (t.endsWith("|") && !t.endsWith("\\|")) t = t.slice(0, -1);
    const cells = [];
    let cur = "";
    for (let i = 0; i < t.length; i++) {
      if (t[i] === "\\" && t[i + 1] === "|") {
        cur += "|";
        i++;
      } else if (t[i] === "|") {
        cells.push(cur.trim());
        cur = "";
      } else cur += t[i];
    }
    cells.push(cur.trim());
    return cells;
  }

  function isTableSeparator(line) {
    const t = String(line || "").trim();
    return t.includes("|") && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(t);
  }

  /* A small, safe Markdown renderer for pasted feedback: escape first, then format.
     Handles headings, paragraphs, bold/italic/code, lists, block quotes (also "&gt;" quotes
     from copied HTML), horizontal rules and pipe tables (WT4's mistake and summary tables). */
  function renderFeedbackHtml(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    let list = null;
    let para = [];
    let quote = [];
    const inline = (s) =>
      escapeHtml(s)
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*\w])\*(?!\s)([^*]+?)\*(?!\w)/g, "$1<em>$2</em>");
    const flushPara = () => {
      if (para.length) out.push("<p>" + para.map(inline).join("<br>") + "</p>");
      para = [];
    };
    const flushList = () => {
      if (list) out.push(`<${list.tag}>` + list.items.map((i) => `<li>${inline(i)}</li>`).join("") + `</${list.tag}>`);
      list = null;
    };
    const flushQuote = () => {
      if (quote.length) out.push("<blockquote>" + quote.map(inline).join("<br>") + "</blockquote>");
      quote = [];
    };
    const flushAll = () => {
      flushPara();
      flushList();
      flushQuote();
    };
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t || /^```/.test(t)) {
        flushAll();
        continue;
      }
      if (CHAT_UI_LINE.test(t)) continue;
      let m;
      if (t.includes("|") && isTableSeparator(lines[i + 1])) {
        flushAll();
        const head = splitTableRow(t);
        const align = splitTableRow(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : ""));
        const rows = [];
        i += 2;
        while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim()) {
          rows.push(splitTableRow(lines[i]));
          i++;
        }
        i--;
        const cols = head.length;
        const cell = (tag, c, k) => `<${tag}${align[k] ? ` style="text-align:${align[k]}"` : ""}>${inline(c || "")}</${tag}>`;
        let html = '<div class="dd-table-wrap"><table><thead><tr>' + head.map((c, k) => cell("th", c, k)).join("") + "</tr></thead><tbody>";
        for (const r of rows) {
          const cells = r.slice(0, cols);
          while (cells.length < cols) cells.push("");
          html += "<tr>" + cells.map((c, k) => cell("td", c, k)).join("") + "</tr>";
        }
        out.push(html + "</tbody></table></div>");
      } else if ((m = /^(#{1,6})\s+(.*)$/.exec(t))) {
        flushAll();
        const lvl = Math.min(6, m[1].length + 2);
        out.push(`<h${lvl}>${inline(m[2].replace(/\s+#+$/, ""))}</h${lvl}>`);
      } else if ((m = /^(?:>|&gt;)\s?(.*)$/.exec(t))) {
        flushPara();
        flushList();
        if (m[1].trim()) quote.push(m[1]);
      } else if ((m = /^([-*+]|\d+[.)])\s+(.*)$/.exec(t))) {
        flushPara();
        flushQuote();
        const tag = /\d/.test(m[1]) ? "ol" : "ul";
        if (!list || list.tag !== tag) {
          flushList();
          list = { tag, items: [] };
        }
        list.items.push(m[2]);
      } else if (/^(-{3,}|\*{3,}|_{3,}|={3,}.*={3,})$/.test(t)) {
        flushAll();
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) out.push("<hr>");
      } else {
        flushList();
        flushQuote();
        para.push(t);
      }
    }
    flushAll();
    return out.join("\n");
  }

  /* One line to show on a collapsed feedback card: the first real sentence, without Markdown. */
  function feedbackPreview(text, max = 110) {
    for (const raw of String(text || "").replace(/\r\n?/g, "\n").split("\n")) {
      const t = raw.trim();
      if (!t || CHAT_UI_LINE.test(t) || /^(#{1,6}\s|\||[-*_=]{3,}|```|===)/.test(t)) continue;
      const plain = t.replace(/^(>|&gt;)\s*/, "").replace(/\*\*|__|`/g, "").replace(/^\*|\*$/g, "").trim();
      if (!plain) continue;
      return plain.length > max ? plain.slice(0, max - 1).trimEnd() + "…" : plain;
    }
    return "";
  }

  function fmtDate(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function quoteBlock(text) {
    const t = String(text || "").trim();
    if (!t) return "> (empty)";
    return t
      .split("\n")
      .map((l) => (l.trim() ? "> " + l : ">"))
      .join("\n");
  }

  function settingsLine(s) {
    s = s || {};
    const parts = [
      `English: ${s.englishVariety || "UK English"}`,
      s.level ? `level: ${s.level}` : "",
      s.subject ? `subject: ${s.subject}` : "",
      s.taskType ? `task: ${s.taskType}` : "",
      `EAL mode: ${s.eal ? "on" : "off"}`,
      s.focus ? `worried about: ${s.focus}` : "",
      `bring back: ${s.returnMode === "summary" ? "conversation summary" : "feedback"}`,
    ].filter(Boolean);
    return parts.join("; ");
  }

  /* How a prompt reached the AI, for the history and the record. */
  function viaLine(via) {
    if (!via || !via.provider) return "copied into the writer's own AI chat";
    const names = { openai: "OpenAI", anthropic: "Anthropic", google: "Google", openrouter: "OpenRouter", ollama: "Ollama on the writer's computer", chatgpt: "ChatGPT (signed in)" };
    return `sent by Sports Reporter to ${names[via.provider] || via.provider}${via.model ? " (" + via.model + ")" : ""}`;
  }

  /* The AI-use record a student can keep or show a teacher. */
  function buildRecordMarkdown(piece, info = {}) {
    const steps = piece.steps || [];
    const sent = steps.filter((s) => s.type === "sent");
    const fb = steps.filter((s) => s.type === "feedback");
    const L = [];
    L.push(`# AI-use record: ${piece.title || "Untitled piece"}`);
    L.push("");
    L.push(
      `Made with Sports Reporter${info.promptVersion ? ` (app prompts v${info.promptVersion})` : ""}. Exported ${fmtDate(info.now || new Date().toISOString())}.`
    );
    L.push("");
    L.push(
      sent.some((s) => s.via)
        ? "Sports Reporter builds a coaching prompt from the writer's chosen tool, settings and writing. Some prompts were sent by Sports Reporter to an AI service the writer chose (named below), and the reply was put into a separate feedback panel; others were pasted into the writer's own AI chat and the reply pasted back. Sports Reporter never writes AI text into the draft: every change to the draft was typed by the writer."
        : "Sports Reporter builds a coaching prompt from the writer's chosen tool, settings and writing. The writer pasted it into their own AI chat and pasted the AI's reply into a separate feedback panel. Sports Reporter never writes AI text into the draft: every change to the draft was typed by the writer."
    );
    L.push("");
    L.push("## Overview");
    L.push("");
    if (piece.practice) L.push("- This is a practice draft: made-up writing that came with Sports Reporter, not the writer's own work.");
    L.push(`- Piece started: ${fmtDate(piece.created)}`);
    L.push(`- Prompts sent to an AI: ${sent.length}`);
    L.push(`- Feedback or summaries received: ${fb.length}`);
    const rewrites = steps.filter((s) => s.type === "rewrite" && s.status === "rewritten").length;
    if (rewrites) L.push(`- Paragraphs rewritten beside the original: ${rewrites}`);
    L.push(`- Tools used: ${[...new Set(sent.map((s) => `${s.toolCode} ${s.toolTitle}`))].join(", ") || "none"}`);
    L.push(`- Current draft: ${formatNumber(countWords(piece.text))} words`);
    L.push("");
    L.push("## Steps");
    for (const step of steps) {
      L.push("");
      if (step.type === "sent") {
        L.push(`### ${fmtDate(step.time)}: sent to the AI with ${step.toolCode} ${step.toolTitle}`);
        L.push("");
        L.push(
          `- What was sent: ${step.scope === "topic" ? "a topic or question" : step.scope === "whole" ? "the whole piece" : step.scope === "mistake" ? "one mistake from a sentence review, to have it explained" : "a selected passage"} (${formatNumber(step.words)} words)`
        );
        if (step.previousText) L.push("- Included the previous version, as a revision for the coach to review");
        const ex = step.options || {};
        const extrasUsed = [
          ex.reply_summary ? "asked for a short summary at the end of the reply" : "",
          ex.previous_summary ? "included a short summary of earlier feedback (shown below)" : "",
          ex.paragraph_numbers ? "numbered the paragraphs sent ([P1], [P2] …)" : "",
        ].filter(Boolean);
        if (extrasUsed.length) L.push(`- Extras: ${extrasUsed.join("; ")}`);
        L.push(`- Settings: ${settingsLine(step.settings)}`);
        L.push(`- Prompt version: v${step.promptVersion || "?"}`);
        L.push(`- How: ${viaLine(step.via)}`);
        if (typeof step.version === "number") L.push(`- Draft version when sent: v${step.version}`);
        L.push("");
        L.push("Text sent:");
        L.push("");
        L.push(quoteBlock(step.text));
        if (step.previousSummary) {
          L.push("");
          L.push("Short summary of earlier feedback sent with it (kept by Sports Reporter and checked by the writer):");
          L.push("");
          L.push(quoteBlock(step.previousSummary));
        }
      } else if (step.type === "feedback") {
        const label =
          step.kind === "summary"
            ? "AI summary of the conversation (the AI's own account)"
            : step.kind === "sentence_review"
              ? "AI sentence review"
              : "AI coach feedback";
        L.push(`### ${fmtDate(step.time)}: ${label}${step.toolCode ? ` from ${step.toolCode}` : ""}`);
        L.push("");
        if (step.via) {
          L.push(`Received directly from ${viaLine(step.via).replace(/^sent by Sports Reporter to /, "")}.`);
          L.push("");
        }
        if (step.imported) {
          L.push("Imported conversation reproduced by the external AI. Check against the original chat.", "");
          for (const t of step.turns) {
            L.push(t.role === "user" ? "Writer" : "Coach", "", quoteBlock(t.content), "");
          }
        }
        if (step.studentTurn) {
          L.push("The writer's reply to the coach before this:");
          L.push("");
          L.push(quoteBlock(step.studentTurn));
          L.push("");
        }
        if (step.rewriteFlag) {
          L.push(
            `Sports Reporter noted that this reply seemed to contain reworded versions of ${step.rewriteFlag} of the writer's sentences.`
          );
          L.push("");
        }
        if (!step.imported) L.push(quoteBlock(step.text));
        if (step.shortSummary && step.shortSummary.text) {
          L.push("");
          L.push(`Short summary Sports Reporter kept from this reply (the AI's own account${step.shortSummary.edited ? ", changed by the writer" : ""}):`);
          L.push("");
          L.push(quoteBlock(step.shortSummary.text));
        } else if (step.shortSummaryRemoved) {
          L.push("");
          L.push("The writer deleted the short summary Sports Reporter kept from this reply.");
        }
        if (step.kind === "sentence_review") {
          if (step.setAside) L.push("The writer set this review aside in Revise.");
          const entries = Object.keys(step.review || {})
            .map((n) => Object.assign({ n: Number(n) }, step.review[n]))
            .filter((e) => e.status && e.status !== "open")
            .sort((a, b) => a.n - b.n);
          L.push("");
          L.push("Sentence review decisions (every revised sentence was typed by the writer):");
          L.push("");
          if (!entries.length) L.push("- None recorded yet.");
          for (const e of entries) {
            const word = { fixed: "revised", skipped: "skipped", unsure: "for later", kept: "original kept" }[e.status] || e.status;
            L.push(`- Sentence ${e.n}: ${word}${e.status === "fixed" && e.applied === false ? " (put into the draft by hand)" : ""}`);
            if (e.original) L.push(`  - Before: ${String(e.original).replace(/\s+/g, " ")}`);
            if (e.status === "fixed" && e.revised) L.push(`  - After, typed by the writer: ${String(e.revised).replace(/\s+/g, " ")}`);
          }
        }
      } else if (step.type === "revision") {
        L.push(`### ${fmtDate(step.time)}: sentence revised by the writer`, "", "Before:", "",
          quoteBlock(step.original), "", "After:", "", quoteBlock(step.revised));
      } else if (step.type === "rewrite") {
        const what = { rewritten: "paragraph rewritten beside the original", kept: "paragraph kept as it was", unsure: "paragraph rewrite marked not sure" }[step.status] || "paragraph rewrite";
        L.push(`### ${fmtDate(step.time)}: ${what}`);
        L.push("");
        L.push("Before:");
        L.push("");
        L.push(quoteBlock(step.original));
        if (step.status === "rewritten") {
          L.push("");
          L.push("After, typed by the writer:");
          L.push("");
          L.push(quoteBlock(step.revised));
        }
      } else if (step.type === "snapshot") {
        const vname = typeof step.v === "number" ? `draft saved as v${step.v}` : "draft saved";
        L.push(`### ${fmtDate(step.time)}: ${vname} (${formatNumber(countWords(step.text))} words)${step.note ? `, ${step.note}` : ""}`);
        L.push("");
        L.push(quoteBlock(step.text));
      }
    }
    L.push("");
    L.push("## Current draft");
    L.push("");
    L.push(quoteBlock(piece.text));
    L.push("");
    return L.join("\n");
  }

  function slug(s) {
    return (
      String(s || "piece")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 50) || "piece"
    );
  }

  // ---------------------------------------------------------------- the Drafts page
  // Columns the Drafts page can sort by, with the direction a first click gives.
  const DRAFT_SORTS = {
    title: { label: "Title", dir: "asc" },
    project: { label: "Project", dir: "asc" },
    words: { label: "Words", dir: "desc" },
    versions: { label: "Versions", dir: "desc" },
    replies: { label: "Feedback", dir: "desc" },
    updated: { label: "Last changed", dir: "desc" },
  };

  /* Rows ({ title, project, words, versions, replies, updated }) in the chosen order.
     Text sorts ignore case; blank projects go last either way; ties keep the newest first. */
  function sortDrafts(rows, key, dir) {
    const k = DRAFT_SORTS[key] ? key : "updated";
    const sign = (dir || DRAFT_SORTS[k].dir) === "asc" ? 1 : -1;
    const text = (v) => String(v || "").trim().toLocaleLowerCase();
    const newest = (a, b) => String(b.updated || "").localeCompare(String(a.updated || ""));
    return [...(rows || [])].sort((a, b) => {
      let c;
      if (k === "title" || k === "project") {
        const x = text(a[k]);
        const y = text(b[k]);
        if (!x !== !y) return x ? -1 : 1;
        c = x.localeCompare(y, undefined, { numeric: true });
      } else if (k === "updated") c = String(a.updated || "").localeCompare(String(b.updated || ""));
      else c = (Number(a[k]) || 0) - (Number(b[k]) || 0);
      return c * sign || newest(a, b);
    });
  }

  /* The projects in use, each once (first spelling wins, case ignored), in A-Z order. */
  function projectNames(rows) {
    const seen = new Map();
    for (const r of rows || []) {
      const name = String((r && r.project) || "").replace(/\s+/g, " ").trim();
      if (name && !seen.has(name.toLocaleLowerCase())) seen.set(name.toLocaleLowerCase(), name);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
  }

  /* A whole, self-contained web page (one .html file) for a saved comparison or an AI-use
     record: its own small stylesheet, no scripts, readable in any browser and when printed.
     body is HTML that the caller has already escaped. */
  const WEB_PAGE_CSS = [
    "body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#1f2933;background:#fff;max-width:820px;margin:32px auto;padding:0 20px;line-height:1.55}",
    "h1{font-size:1.5rem;margin:0 0 4px}h2,h4{font-size:1.2rem;margin:26px 0 6px;border-bottom:1px solid #d5dbe1;padding-bottom:4px}h3,h5,h6{font-size:1.02rem;margin:18px 0 4px}",
    ".dd-page-meta{color:#52606d;font-size:.9rem;margin:0 0 16px}",
    ".dd-diff{font-family:Georgia,'Times New Roman',serif;font-size:1.05rem;line-height:1.75;white-space:pre-wrap;border:1px solid #d5dbe1;border-radius:8px;padding:14px 18px}",
    "ins{background:#dff3e4;color:#14532d;text-decoration:underline}del{background:#fde2e1;color:#8a1c1c;text-decoration:line-through}",
    "blockquote{margin:6px 0;padding:6px 12px;border-left:3px solid #9aa5b1;background:#f5f7fa;white-space:pre-wrap}",
    "table{border-collapse:collapse;margin:8px 0}th,td{border:1px solid #d5dbe1;padding:4px 8px;text-align:left;vertical-align:top}",
    "code{background:#f0f2f5;padding:0 3px;border-radius:3px}",
    ".dd-page-foot{color:#52606d;font-size:.85rem;margin-top:30px;border-top:1px solid #d5dbe1;padding-top:8px}",
    "@media print{body{margin:0;max-width:none}.dd-diff{border:0;padding:0}}",
  ].join("\n");

  function webPage({ title, meta = [], body = "", foot = "" } = {}) {
    const t = escapeHtml(title || "Sports Reporter");
    return (
      '<!DOCTYPE html>\n<html lang="en-GB">\n<head>\n<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      `<title>${t}</title>\n<style>\n${WEB_PAGE_CSS}\n</style>\n</head>\n<body>\n` +
      `<h1>${t}</h1>\n` +
      (meta.length ? `<p class="dd-page-meta">${meta.map(escapeHtml).join("<br>")}</p>\n` : "") +
      body +
      `\n<p class="dd-page-foot">${escapeHtml(foot || "Saved from Sports Reporter.")}</p>\n</body>\n</html>\n`
    );
  }

  // The testing kit's output collector uses paired, numbered, fenced Markdown turns.
  function collectorPrompt(sent, test) {
    return [
      "The tutoring session is finished. Produce a Markdown record of this session only. Do not answer as the tutor.",
      "Start at the Draft Desk prompt for " + sent.toolCode + ". Exclude this instruction and unrelated chats.",
      test ? "Include the entire opening prompt as the first Student message." :
        "For the first Student message include only the text between <<<STUDENT WRITING START>>> and <<<STUDENT WRITING END>>> in the opening request, without the markers or template.",
      "Include every reply and follow-up through the answer immediately before this instruction.",
      "Reproduce each message verbatim, including errors, blank lines and formatting. Never summarise or invent missing text. If anything is unavailable, mark the reproduction No and say where it stops.",
      "Use the format below. Repeat the Student and Toolkit pair for each exchange, increasing the number by one per pair. Use four backticks around each message, or more than the longest run inside it. No outer code block.",
      test ? "Include the actual AI model and plan if known, otherwise write unknown. Finish with collector declarations about any omissions and blank tester notes." : "Return only the record. Leave out commentary.",
      "",
      "# Test record: " + (test?.code || sent.toolCode) + " - " + sent.toolTitle,
      "## Metadata", "| Field | Value |", "|---|---|",
      "| Request | " + sent.id + " |", "| Tool tested | " + sent.toolCode + " |",
      ...(test ? ["| Test code | " + test.code + " |","| AI tool/model | unknown |","| Plan/access level | unknown |"] : []),
      "| Number of turns reproduced | [number of pairs] |", "| Reproduction complete? | Yes or No |",
      "## Transcript", "### Turn 1 - Student","~~~~",test ? "[original Draft Desk prompt]" : "[original student writing]","~~~~",
      "### Turn 1 - Toolkit","~~~~","[original reply]","~~~~"
    ].join("\n").replace(/^~~~~$/gm, "\u0060".repeat(4));
  }

  function parseCollector(raw) {
    const lines = raw.replace(/\r\n?/g,"\n").split("\n");
    const start = lines.findIndex(line => /^##\s+Transcript\s*$/i.test(line.trim()));
    if (start < 0) throw Error("Paste the complete Markdown record including the Transcript heading.");
    const meta = Object.create(null);
    for (const line of lines.slice(0,start)) {
      const row = line.match(/^\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*$/);
      if (!row) continue;
      const key = row[1].toLowerCase();
      if (key in meta) throw Error("Duplicate metadata field: " + key);
      meta[key] = row[2];
    }
    const turns = [];
    let i = start + 1;
    const skip = () => { while (i < lines.length && !lines[i].trim()) i++; };
    skip();
    while (i < lines.length && !/^##\s+(?:Collector declarations|Tester notes)/i.test(lines[i])) {
      const head = lines[i++].trim().match(/^###\s+Turn\s+(\d+)\s*[-\u2013\u2014]\s*(Student|Toolkit|User|Tutor|Assistant)$/i);
      const user = turns.length % 2 === 0;
      if (!head || Number(head[1]) !== Math.floor(turns.length/2)+1 || /^(Student|User)$/i.test(head[2]) !== user)
        throw Error("Check the order and numbering of the Student and Toolkit pairs.");
      skip();
      const fence = (lines[i++] || "").trim();
      if (!/^(?:\x60{3,}|~{3,})$/.test(fence)) throw Error("Each message needs its own fenced block.");
      const first = i;
      while (i < lines.length && lines[i].trim() !== fence) i++;
      const content = lines.slice(first,i).join("\n");
      if (i === lines.length || !content.trim()) throw Error("A message is empty or cut off. Check the original chat.");
      turns.push({role:user ? "user" : "assistant",content});
      i++;
      skip();
    }
    if (!turns.length || turns.length % 2) throw Error("The record needs a complete student and tutor pair.");
    const count = Number(meta["number of turns reproduced"]);
    const complete = /^yes[.!]?$/i.test(meta["reproduction complete?"] || "") && count === turns.length/2;
    return {meta, turns, complete, declarations:lines.slice(i).join("\n").trim()};
  }

  function collectorBlock(text) {
    const fence = "\u0060".repeat((String(text).match(/\x60{4,}/g) || []).reduce((n,x)=>Math.max(n,x.length+1),4));
    return fence + "\n" + text + "\n" + fence;
  }

  return {
    collectorPrompt, parseCollector, collectorBlock,
    webPage,
    DRAFT_SORTS,
    sortDrafts,
    projectNames,
    countWords,
    formatNumber,
    checkTemplate,
    fillTemplate,
    applyOptions,
    SHORT_SUMMARY_FIELDS,
    parseShortSummary,
    readShortSummary,
    stripShortSummary,
    shortSummaryText,
    buildFillValues,
    sendWarnings,
    parseReply,
    rewriteCheck,
    splitSentences,
    renderFeedbackHtml,
    feedbackPreview,
    escapeHtml,
    buildRecordMarkdown,
    settingsLine,
    LEVELS,
    DEFAULT_LEVEL,
    levelId,
    levelLabel,
    levelLine,
    viaLine,
    fmtDate,
    slug,
    NOT_GIVEN,
  };
});
