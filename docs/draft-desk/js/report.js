/* Draft Desk analysis report: one self-contained web page about one draft, for the student
   and for a teacher they choose to show it to. Built only from what Draft Desk already holds
   (versions, prompts, replies, sentence review decisions, paragraph rewrites); nothing is
   sent to an AI. No DOM and no scripts in the page, so it is tested with Node
   (node src/draft-desk/test-core.mjs) and opens, prints and emails safely.
   Loaded in the browser as window.DraftDeskReport. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskReport = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------------------------------------------------------------- the reply summary
  /* The short summary at the end of a reply (R3, "=== DRAFT DESK SHORT SUMMARY ==="). Draft Desk
     stores it on the feedback step as step.shortSummary ({ text, mainPoint, where, nextStep,
     openPoints, edited, ... }); step.text keeps the whole reply. When the student deletes the
     summary, step.shortSummaryRemoved is set and nothing is shown. A reply with neither (saved
     before Draft Desk read summaries) has its block read from the text. Returns { lines: [{ label, value }], text, openPoints, where } or null. */
  const SUMMARY_START = /^\s*=+\s*DRAFT DESK SHORT SUMMARY\s*=+\s*$/i;
  const SUMMARY_END = /^\s*=+\s*END DRAFT DESK SHORT SUMMARY\s*=+\s*$/i;
  function summaryLines(body) {
    const lines = [];
    for (const raw of String(body || "").replace(/\r\n?/g, "\n").split("\n")) {
      const t = raw.replace(/^\s*[-*•]\s+/, "").replace(/\*\*|__|`/g, "").trim();
      if (!t) continue;
      const m = /^([A-Za-z][A-Za-z ()\/'’-]{1,40}):\s*(.*)$/.exec(t);
      if (m) lines.push({ label: m[1].trim(), value: m[2].trim() });
      else if (lines.length) lines[lines.length - 1].value += (lines[lines.length - 1].value ? " " : "") + t;
      else lines.push({ label: "", value: t });
    }
    return lines;
  }
  function summaryOf(step, markers) {
    if (!step || step.shortSummaryRemoved) return null; // the student deleted it: the block stays in step.text
    const given = step.shortSummary;
    if (given && typeof given === "object" && String(given.text || "").trim()) return shaped(given.text, given);
    if (typeof given === "string" && given.trim()) return shaped(given, {});
    const start = markers && markers.short_summary_start;
    const end = markers && markers.short_summary_end;
    const rows = String(step.text || "").replace(/\r\n?/g, "\n").split("\n");
    let from = -1;
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i].trim();
      if ((start && r.includes(start)) || (!start && SUMMARY_START.test(r))) {
        from = i;
        break;
      }
    }
    if (from < 0) return null;
    const body = [];
    for (let i = from + 1; i < rows.length; i++) {
      const r = rows[i].trim();
      if ((end && r.includes(end)) || (!end && SUMMARY_END.test(r))) break;
      body.push(rows[i]);
    }
    const text = body.join("\n").trim();
    return text ? shaped(text, {}) : null;
  }
  function shaped(text, fields) {
    const lines = summaryLines(text).filter((l) => !/^tool$/i.test(l.label));
    const find = (re) => (lines.find((l) => re.test(l.label)) || {}).value || "";
    const list = (v) => (Array.isArray(v) ? v : String(v || "").split(/\s*;\s*|\s*,\s*(?=P\d)/)).map((x) => String(x).trim()).filter((x) => x && !/^(none|nothing|none yet)\.?$/i.test(x));
    return {
      lines,
      text: String(text).trim(),
      openPoints: list(fields.openPoints || find(/^open points?$/i)),
      where: list(fields.where || find(/^where$/i)),
      nextStep: fields.nextStep || find(/^next step$/i),
      edited: !!fields.edited,
    };
  }
  /* The reply without its summary block, for the full text shown on request. */
  function withoutSummary(text) {
    const rows = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    let inside = false;
    for (const r of rows) {
      if (SUMMARY_START.test(r)) inside = true;
      else if (inside && SUMMARY_END.test(r)) inside = false;
      else if (!inside) out.push(r);
    }
    return out.join("\n").trim();
  }

  // ---------------------------------------------------------------- analysis
  const STATUS = ["fixed", "unsure", "skipped", "open"];
  const STATUS_LABEL = { fixed: "Revised by the writer", unsure: "Marked not sure", skipped: "Left as it was", open: "Not looked at yet" };
  const SCOPE_LABEL = { whole: "the whole piece", selection: "a selected passage", mistake: "one mistake, to have it explained" };

  function typeKey(t) {
    const s = String(t || "").replace(/\s+/g, " ").trim().toLowerCase();
    return s || "not given";
  }

  /* Everything the page shows, worked out once. deps: { C, S, D } (core, sentences, diff). */
  function analyse(piece, deps, info = {}) {
    const { C, S, D } = deps;
    const steps = (piece && piece.steps) || [];
    const markers = info.markers || {};
    const nowText = String(piece.text || "");

    // Versions, oldest first, then the draft now when it differs from the last version.
    const snaps = steps.filter((s) => s.type === "snapshot").slice().sort((a, b) => (a.v ?? 0) - (b.v ?? 0) || String(a.time).localeCompare(String(b.time)));
    const versions = snaps.map((s) => ({ key: typeof s.v === "number" ? "v" + s.v : "saved", time: s.time, note: s.note || "", text: String(s.text || ""), words: C.countWords(s.text) }));
    if (!versions.length || versions[versions.length - 1].text !== nowText) versions.push({ key: "now", time: piece.updated || info.now, note: "the draft now", text: nowText, words: C.countWords(nowText) });
    versions.forEach((v, i) => {
      if (!i) return (v.added = v.removed = 0);
      const st = D.diffStats(D.diffWords(versions[i - 1].text, v.text));
      v.added = st.added;
      v.removed = st.removed;
    });

    const sent = steps.filter((s) => s.type === "sent");
    const sentById = new Map(sent.map((s) => [s.id, s]));
    const replies = steps.filter((s) => s.type === "feedback");

    // Tools: how often each was asked and answered.
    const tools = new Map();
    const tool = (code, title) => {
      const k = code || "?";
      if (!tools.has(k)) tools.set(k, { code: k, title: title || "", sends: 0, replies: 0 });
      const t = tools.get(k);
      if (!t.title && title) t.title = title;
      return t;
    };
    for (const s of sent) tool(s.toolCode, s.toolTitle).sends++;
    for (const f of replies) tool(f.toolCode, f.toolTitle).replies++;

    // Sentence reviews: every mistake with its paragraph, type and what the student did.
    const reviews = [];
    for (const f of replies.filter((x) => x.kind === "sentence_review")) {
      const s = sentById.get(f.forSentId);
      const parsed = S.parseSentenceReview(f.text, markers);
      const matched = S.matchReview(parsed, s && s.sentences);
      const paras = s ? S.splitParagraphs(s.text) : [];
      const paraOf = (card) => {
        if (!(card.start >= 0)) return 0;
        const p = paras.find((x) => card.start >= x.start && card.start < x.end + 1);
        return p ? p.n : 0;
      };
      const cards = matched.cards.map((c) => {
        const d = (f.review || {})[c.n] || {};
        const status = d.status === "kept" ? "skipped" : STATUS.includes(d.status) ? d.status : "open";
        return { n: c.n, paragraph: paraOf(c), original: c.original, mistakes: c.mistakes, status, revised: status === "fixed" ? d.revised || "" : "" };
      });
      const mistakes = cards.reduce((n, c) => n + c.mistakes.length, 0);
      reviews.push({
        id: f.id,
        time: f.time,
        toolCode: f.toolCode || "WT4-S",
        firstFocus: parsed.firstFocus || "",
        meaning: parsed.meaning || "",
        checked: s && s.sentences ? s.sentences.length : 0,
        paragraphs: paras.map((p) => ({ n: p.n, text: p.text })),
        cards,
        mistakes,
        version: s && typeof s.version === "number" ? s.version : null,
        setAside: !!f.setAside,
      });
    }
    const byType = new Map();
    const byStatus = { fixed: 0, unsure: 0, skipped: 0, open: 0 };
    let mistakeCount = 0;
    for (const r of reviews) {
      for (const c of r.cards) {
        byStatus[c.status]++;
        for (const m of c.mistakes) {
          mistakeCount++;
          const k = typeKey(m.type);
          byType.set(k, (byType.get(k) || 0) + 1);
        }
      }
    }
    // The most recent review is the one shown paragraph by paragraph.
    // A review the student set aside is still listed, but not chosen here (0.20.0).
    const kept = reviews.filter((r) => !r.setAside);
    const latest = kept[kept.length - 1] || reviews[reviews.length - 1] || null;
    const byParagraph = latest
      ? latest.paragraphs.map((p) => ({ n: p.n, text: p.text, count: latest.cards.filter((c) => c.paragraph === p.n).reduce((n, c) => n + c.mistakes.length, 0) }))
      : [];

    const feedback = replies.map((f) => {
      const s = sentById.get(f.forSentId);
      return {
        id: f.id,
        time: f.time,
        kind: f.kind,
        toolCode: f.toolCode || "",
        toolTitle: f.toolTitle || "",
        via: f.via || null,
        studentTurn: f.studentTurn || "",
        rewriteFlag: f.rewriteFlag || 0,
        summary: f.kind === "sentence_review" ? null : summaryOf(f, markers),
        preview: C.feedbackPreview(f.kind === "sentence_review" ? "" : withoutSummary(f.text), 220),
        text: f.kind === "sentence_review" ? "" : withoutSummary(f.text),
        scope: s ? s.scope : "",
        words: s ? s.words : 0,
        version: s && typeof s.version === "number" ? s.version : null,
      };
    });

    const rewrites = steps.filter((s) => s.type === "rewrite");
    const o = piece.options || {};
    return {
      title: piece.title || "Untitled draft",
      project: piece.project || "",
      practice: !!piece.practice,
      level: o.level ? C.levelLabel(o.level) : info.defaultLevel ? C.levelLabel(info.defaultLevel) : "",
      subject: o.subject || "",
      taskType: o.taskType || "",
      created: piece.created || "",
      updated: piece.updated || "",
      wordsNow: C.countWords(nowText),
      wordsFirst: versions.length ? versions[0].words : 0,
      versions,
      savedVersions: snaps.length,
      sent: sent.map((s) => ({ id: s.id, time: s.time, toolCode: s.toolCode, toolTitle: s.toolTitle, scope: s.scope, words: s.words, version: typeof s.version === "number" ? s.version : null, via: s.via || null, text: s.text || "", settings: s.settings || {} })),
      tools: [...tools.values()].sort((a, b) => b.sends + b.replies - (a.sends + a.replies) || a.code.localeCompare(b.code)),
      feedback,
      reviews,
      latestReview: latest,
      byType: [...byType.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count || a.type.localeCompare(b.type)),
      byParagraph,
      byStatus,
      mistakeCount,
      sentencesWithMistakes: reviews.reduce((n, r) => n + r.cards.length, 0),
      revisions: steps.filter(s => s.type === "revision").map(s => ({time: s.time})),
      rewrites: rewrites.map((r) => ({ time: r.time, status: r.status, original: r.original || "", revised: r.revised || "" })),
      rewriteFlags: feedback.filter((f) => f.rewriteFlag).length,
      summaries: feedback.filter((f) => f.summary).length,
      direct: sent.some((s) => s.via),
    };
  }

  // ---------------------------------------------------------------- the page
  const CSS = `
:root{color-scheme:light;--bg:#fff;--card:#f7f8fa;--ink:#191919;--ink2:#5b6470;--line:#e3e6ea;--axis:#c2c2c2;--accent:#257de0;--accent-soft:#e8f1fc;
--good:#0aac23;--good-ink:#006c10;--warn:#fbb315;--muted:#b9c0c8;--open:#e3e6ea;--ins:#dff3e4;--ins-ink:#14532d;--del:#fde2e1;--del-ink:#8a1c1c}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;--bg:#191919;--card:#222426;--ink:#efefef;--ink2:#a3a9b0;--line:#33373b;--axis:#474747;--accent:#338ced;--accent-soft:#1d2a3a;
--good:#0aac23;--good-ink:#53c556;--warn:#fbb315;--muted:#6b737c;--open:#3a3f44;--ins:#163a22;--ins-ink:#b7ebc5;--del:#4a1e1e;--del-ink:#f6c1c1}}
:root[data-theme="dark"]{color-scheme:dark;--bg:#191919;--card:#222426;--ink:#efefef;--ink2:#a3a9b0;--line:#33373b;--axis:#474747;--accent:#338ced;--accent-soft:#1d2a3a;
--good:#0aac23;--good-ink:#53c556;--warn:#fbb315;--muted:#6b737c;--open:#3a3f44;--ins:#163a22;--ins-ink:#b7ebc5;--del:#4a1e1e;--del-ink:#f6c1c1}
*{box-sizing:border-box}
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--bg);max-width:1000px;margin:0 auto;padding:28px 22px 40px;line-height:1.5}
h1{font-size:1.6rem;margin:0 0 4px;line-height:1.25}
h2{font-size:1.25rem;margin:34px 0 4px;padding-top:10px;border-top:1px solid var(--line)}
h3{font-size:1.02rem;margin:18px 0 6px}
p{margin:6px 0}
.meta{color:var(--ink2);font-size:.92rem;margin:0 0 6px}
.lead{color:var(--ink2);margin:2px 0 12px;font-size:.95rem}
.note{background:var(--accent-soft);border-radius:8px;padding:10px 14px;font-size:.93rem;margin:12px 0}
.note.practice{background:#fff4d6;color:#4a3500}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .note.practice{background:#3b3017;color:#ffe3a3}}
:root[data-theme="dark"] .note.practice{background:#3b3017;color:#ffe3a3}
nav.toc{font-size:.92rem;margin:12px 0 0}
nav.toc a{color:var(--accent);margin-right:14px;white-space:nowrap}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:16px 0 4px}
.tile{background:var(--card);border-radius:10px;padding:10px 14px}
.tile b{display:block;font-size:1.6rem;font-weight:650;line-height:1.2;font-variant-numeric:tabular-nums}
.tile span{color:var(--ink2);font-size:.85rem}
.tile small{display:block;color:var(--ink2);font-size:.8rem}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;align-items:start}
.chart{background:var(--card);border-radius:10px;padding:12px 14px}
.chart h3{margin:0 0 8px;font-size:.95rem}
.chart svg{display:block;width:100%;max-width:640px;height:auto;overflow:visible}
.chart text{fill:var(--ink);font-size:12px;font-family:inherit}
.chart text.dim{fill:var(--ink2)}
.bar{fill:var(--accent)}
.gridline{stroke:var(--line);stroke-width:1}
.axis{stroke:var(--axis);stroke-width:1}
.hbar{display:grid;grid-template-columns:minmax(90px,38%) 1fr auto;gap:4px 8px;align-items:center;font-size:.88rem}
.hbar .track{height:14px;position:relative}
.hbar .fill{position:absolute;left:0;top:1px;bottom:1px;background:var(--accent);border-radius:0 4px 4px 0;min-width:3px}
.hbar .n{font-variant-numeric:tabular-nums;color:var(--ink2);min-width:2ch;text-align:right}
.stack{display:flex;height:22px;border-radius:5px;overflow:hidden;gap:2px;margin:4px 0 8px}
.stack i{display:block;height:100%}
.legend{list-style:none;padding:0;margin:0;font-size:.88rem;display:grid;gap:3px}
.legend li{display:flex;align-items:center;gap:7px}
.sw{display:inline-block;width:11px;height:11px;border-radius:3px;flex:none}
.s-fixed{background:var(--good)}.s-unsure{background:var(--warn)}.s-skipped{background:var(--muted)}.s-open{background:var(--open);outline:1px solid var(--axis);outline-offset:-1px}
.paras{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 6px}
.paras a{display:inline-flex;align-items:center;justify-content:center;min-width:34px;height:34px;padding:0 6px;border-radius:6px;font-size:.8rem;text-decoration:none;color:var(--ink);border:1px solid var(--line);font-variant-numeric:tabular-nums}
.paras a b{font-weight:650}
table{border-collapse:collapse;width:100%;font-size:.9rem;margin:8px 0}
th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
th{color:var(--ink2);font-weight:600;font-size:.82rem}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.plus{color:var(--good-ink)}.minus{color:var(--del-ink)}
details{border:1px solid var(--line);border-radius:8px;margin:8px 0;background:var(--bg)}
details>summary{cursor:pointer;padding:8px 12px;list-style-position:outside;margin-left:14px}
details>summary::marker{color:var(--ink2)}
details[open]>summary{border-bottom:1px solid var(--line)}
details>.in{padding:8px 14px 12px}
details details{margin:8px 0}
.sumline{color:var(--ink2);font-size:.86rem;margin-left:6px}
.tag{display:inline-block;font-size:.75rem;padding:1px 7px;border-radius:999px;background:var(--card);border:1px solid var(--line);color:var(--ink2);margin-left:6px;white-space:nowrap}
.tag.fixed{border-color:var(--good);color:var(--good-ink)}
.quote{margin:6px 0;padding:6px 12px;border-left:3px solid var(--axis);background:var(--card);white-space:pre-wrap;font-family:Georgia,"Times New Roman",serif}
.diff{font-family:Georgia,"Times New Roman",serif;white-space:pre-wrap;line-height:1.7}
ins{background:var(--ins);color:var(--ins-ink);text-decoration:underline}
del{background:var(--del);color:var(--del-ink);text-decoration:line-through}
mark{background:#ffe9a8;color:inherit;border-radius:2px;padding:0 1px}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) mark{background:#6b5410}}
:root[data-theme="dark"] mark{background:#6b5410}
.mistake{border-top:1px dashed var(--line);padding:6px 0 2px;margin-top:6px;font-size:.92rem}
.mistake dl{display:grid;grid-template-columns:max-content 1fr;gap:2px 10px;margin:4px 0}
.mistake dt{color:var(--ink2)}
.mistake dd{margin:0}
.summary dl{display:grid;grid-template-columns:max-content 1fr;gap:3px 12px;margin:6px 0}
.summary dt{color:var(--ink2);font-weight:600}
.summary dd{margin:0}
.fb{font-size:.94rem}
.fb h4,.fb h5,.fb h6{margin:10px 0 4px;font-size:.98rem}
.fb blockquote{margin:6px 0;padding:4px 10px;border-left:3px solid var(--axis);background:var(--card)}
.empty{color:var(--ink2);font-style:italic}
.foot{color:var(--ink2);font-size:.85rem;margin-top:34px;border-top:1px solid var(--line);padding-top:10px}
@media print{body{max-width:none;padding:0}details{break-inside:avoid-page}details::details-content{content-visibility:visible;display:block}details>summary{list-style:none;margin-left:0}nav.toc{display:none}.chart,.tile{border:1px solid var(--line)}}
`;

  function make(deps) {
    const { C, D } = deps;
    const esc = (s) => C.escapeHtml(s == null ? "" : String(s));
    const num = (n) => C.formatNumber(n || 0);
    const date = (iso) => (iso ? esc(C.fmtDate(iso)) : "");
    const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many || one + "s"}`;
    const short = (s, max = 90) => {
      const t = String(s || "").replace(/\s+/g, " ").trim();
      return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
    };
    const quote = (t) => `<div class="quote">${esc(String(t || "").trim()) || "(empty)"}</div>`;
    const via = (v) => esc(C.viaLine(v));
    const details = (summary, inner, open) => `<details${open ? " open" : ""}><summary>${summary}</summary><div class="in">${inner}</div></details>`;

    function tile(value, label, sub) {
      return `<div class="tile"><b>${value}</b><span>${esc(label)}</span>${sub ? `<small>${sub}</small>` : ""}</div>`;
    }

    /* Word count of each version as columns (one series, one hue, labelled bars). */
    function wordsChart(versions) {
      const vs = versions.slice(-16);
      const max = Math.max(1, ...vs.map((v) => v.words));
      const W = 560, H = 160, L = 8, B = 24, T = 18;
      const step = (W - L) / vs.length;
      const bw = Math.min(46, step * 0.62);
      const y = (n) => T + (H - T - B) * (1 - n / max);
      let g = `<line class="axis" x1="${L}" x2="${W}" y1="${H - B}" y2="${H - B}"/>`;
      vs.forEach((v, i) => {
        const x = L + step * i + (step - bw) / 2;
        const top = y(v.words);
        const h = Math.max(1, H - B - top);
        const r = Math.min(4, h / 2, bw / 2);
        g += `<path class="bar" d="M${x},${H - B} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${H - B} Z"><title>${esc(v.key)}: ${num(v.words)} words${v.note ? " (" + esc(v.note) + ")" : ""}</title></path>`;
        g += `<text x="${x + bw / 2}" y="${top - 5}" text-anchor="middle">${num(v.words)}</text>`;
        g += `<text class="dim" x="${x + bw / 2}" y="${H - 7}" text-anchor="middle">${esc(v.key)}</text>`;
      });
      return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Words in each version">${g}</svg>`;
    }

    function hbars(rows, label) {
      const max = Math.max(1, ...rows.map((r) => r.count));
      return `<div class="hbar" role="list" aria-label="${esc(label)}">${rows
        .map((r) => `<span role="listitem">${esc(r.type)}</span><span class="track"><i class="fill" style="width:${((r.count / max) * 100).toFixed(1)}%"></i></span><span class="n">${num(r.count)}</span>`)
        .join("")}</div>`;
    }

    function statusChart(byStatus) {
      const total = STATUS.reduce((n, k) => n + byStatus[k], 0);
      if (!total) return "";
      const bar = STATUS.filter((k) => byStatus[k])
        .map((k) => `<i class="s-${k}" style="flex:${byStatus[k]}" title="${esc(STATUS_LABEL[k])}: ${byStatus[k]}"></i>`)
        .join("");
      const legend = STATUS.map((k) => `<li><span class="sw s-${k}"></span>${esc(STATUS_LABEL[k])}: <b>${num(byStatus[k])}</b></li>`).join("");
      return `<div class="stack" role="img" aria-label="What the writer did with each sentence">${bar}</div><ul class="legend">${legend}</ul>`;
    }

    /* Paragraph strip: one square per paragraph, darker with more mistakes, linking to its detail. */
    function paragraphStrip(rows, reviewId) {
      const max = Math.max(1, ...rows.map((r) => r.count));
      return `<div class="paras">${rows
        .map((r) => {
          const a = r.count ? 0.15 + 0.75 * (r.count / max) : 0;
          const bg = r.count ? `background:rgba(37,125,224,${a.toFixed(2)});${a > 0.55 ? "color:#fff;" : ""}` : "";
          return `<a href="#${esc(reviewId)}-p${r.n}" style="${bg}" title="Paragraph ${r.n}: ${plural(r.count, "mistake")}. ${esc(short(r.text, 80))}">P${r.n}&nbsp;<b>${r.count}</b></a>`;
        })
        .join("")}</div>`;
    }

    function highlight(sentence, mistakes) {
      let out = esc(sentence);
      const seen = new Set();
      for (const m of mistakes) {
        const w = String(m.words || "").trim();
        if (!w || seen.has(w)) continue;
        seen.add(w);
        const e = esc(w);
        const at = out.indexOf(e);
        if (at >= 0) out = out.slice(0, at) + "<mark>" + e + "</mark>" + out.slice(at + e.length);
      }
      return out;
    }

    function sentenceCard(c) {
      const tag = c.status === "fixed" ? `<span class="tag fixed">✓ revised</span>` : `<span class="tag">${esc({ unsure: "not sure", skipped: "left as it was", open: "not looked at" }[c.status])}</span>`;
      const mist = c.mistakes
        .map(
          (m, i) => `<div class="mistake"><b>${i + 1}. ${esc(m.type || "Mistake")}</b><dl>${m.words ? `<dt>Words</dt><dd>${esc(m.words)}</dd>` : ""}${m.correction ? `<dt>Correction</dt><dd>${esc(m.correction)}</dd>` : ""}${m.explanation ? `<dt>Why</dt><dd>${esc(m.explanation)}</dd>` : ""}${m.note ? `<dt>Grammar note</dt><dd>${esc(m.note)}</dd>` : ""}</dl></div>`
        )
        .join("");
      const after = c.status === "fixed" && c.revised ? `<p><b>After, typed by the writer:</b></p><div class="quote">${esc(c.revised)}</div>` : "";
      return details(`Sentence ${c.n}${tag}<span class="sumline">${esc(short(c.original, 70))}</span>`, `<div class="quote">${highlight(c.original, c.mistakes)}</div>${mist}${after}`);
    }

    function reviewBlock(r, isLatest) {
      const groups = new Map();
      for (const c of r.cards) {
        if (!groups.has(c.paragraph)) groups.set(c.paragraph, []);
        groups.get(c.paragraph).push(c);
      }
      const paraHtml = [...groups.keys()]
        .sort((a, b) => (a || 1e9) - (b || 1e9))
        .map((p) => {
          const cards = groups.get(p);
          const n = cards.reduce((k, c) => k + c.mistakes.length, 0);
          const fixed = cards.filter((c) => c.status === "fixed").length;
          const para = r.paragraphs.find((x) => x.n === p);
          return `<div id="${esc(r.id)}-p${p}">${details(
            `${p ? "Paragraph " + p : "Other sentences"}<span class="sumline">${plural(n, "mistake")} in ${plural(cards.length, "sentence")}, ${num(fixed)} revised${para ? " · " + esc(short(para.text, 60)) : ""}</span>`,
            cards.map(sentenceCard).join("")
          )}</div>`;
        })
        .join("");
      const head = `${esc(r.toolCode)} sentence review, ${date(r.time)}<span class="sumline">${plural(r.mistakes, "mistake")} in ${plural(r.cards.length, "sentence")}${r.checked ? ` of ${num(r.checked)} checked` : ""}${r.version !== null ? `, draft v${r.version}` : ""}${r.setAside ? ", set aside by the writer" : ""}</span>`;
      const focus = (r.firstFocus ? `<p><b>First focus:</b> ${esc(r.firstFocus)}</p>` : "") + (r.meaning ? `<p><b>Most affects meaning:</b> ${esc(r.meaning)}</p>` : "");
      return details(head, focus + (paraHtml || `<p class="empty">No mistakes were found in this review.</p>`), isLatest);
    }

    function summaryHtml(s) {
      if (!s) return "";
      const labelled = s.lines.filter((l) => l.label);
      const body = labelled.length
        ? `<dl>${s.lines.map((l) => `<dt>${esc(l.label || "Note")}</dt><dd>${esc(l.value)}</dd>`).join("")}</dl>`
        : `<p>${esc(s.text)}</p>`;
      return `<div class="summary">${body}</div>`;
    }

    function feedbackBlock(f) {
      const kind = f.kind === "summary" ? "AI summary of the conversation" : "Coach feedback";
      const head = `${esc(f.toolCode)} ${esc(f.toolTitle)}, ${date(f.time)}<span class="sumline">${esc(kind)}${f.version !== null ? `, on draft v${f.version}` : ""}</span>${f.rewriteFlag ? `<span class="tag">reworded sentences noted</span>` : ""}`;
      const sum = f.summary
        ? `<p class="lead">Short summary the coach gave at the end of its reply${f.summary.edited ? " (edited by the writer)" : ""}:</p>${summaryHtml(f.summary)}`
        : f.preview
          ? `<p class="lead">Opening of the reply:</p><p>${esc(f.preview)}</p>`
          : "";
      const what = `<p class="meta">Sent: ${esc(SCOPE_LABEL[f.scope] || "text from the draft")}${f.words ? ` (${plural(f.words, "word")})` : ""}. How: ${via(f.via)}.</p>`;
      const student = f.studentTurn ? details("The writer's reply to the coach before this", quote(f.studentTurn)) : "";
      const flag = f.rewriteFlag
        ? `<p class="meta">Sports Reporter noticed that this reply seemed to contain reworded versions of ${plural(f.rewriteFlag, "of the writer's sentences", "of the writer's sentences")}. Every change to the draft is still typed by the writer.</p>`
        : "";
      const full = f.text ? details("Read the whole reply", `<div class="fb">${C.renderFeedbackHtml(f.text)}</div>`) : "";
      return details(head, what + sum + flag + student + full);
    }

    function versionsTable(m) {
      const rows = m.versions
        .map((v, i) => {
          const change = i ? `<span class="plus">+${num(v.added)}</span> / <span class="minus">−${num(v.removed)}</span>` : "first";
          const diff = i ? details(`What changed from ${esc(m.versions[i - 1].key)} to ${esc(v.key)}`, `<div class="diff">${D.diffHtml(D.diffWords(m.versions[i - 1].text, v.text)) || "(no change)"}</div>`) : details(`Read ${esc(v.key)}`, quote(v.text));
          return `<tr><td><b>${esc(v.key)}</b></td><td>${date(v.time)}</td><td>${esc(v.note)}</td><td class="num">${num(v.words)}</td><td class="num">${change}</td></tr><tr><td></td><td colspan="4">${diff}</td></tr>`;
        })
        .join("");
      return `<table><thead><tr><th>Version</th><th>Saved</th><th>Note</th><th class="num">Words</th><th class="num">Words added / removed</th></tr></thead><tbody>${rows}</tbody></table>`;
    }

    function timeline(m) {
      const items = [];
      for (const v of m.versions) if (v.key !== "now") items.push({ time: v.time, what: `Saved ${v.key}${v.note ? ": " + v.note : ""}`, tool: "", extra: `${num(v.words)} words` });
      for (const s of m.sent) items.push({ time: s.time, what: `Asked the coach about ${SCOPE_LABEL[s.scope] || "text"}`, tool: `${s.toolCode} ${s.toolTitle}`, extra: `${num(s.words)} words${s.version !== null ? ", v" + s.version : ""}`, text: s.text, settings: s.settings, via: s.via });
      for (const f of m.feedback) items.push({ time: f.time, what: f.kind === "sentence_review" ? "Sentence review came back" : f.kind === "summary" ? "Conversation summary came back" : "Feedback came back", tool: `${f.toolCode} ${f.toolTitle}`, extra: f.via ? "direct" : "pasted" });
      for (const r of m.revisions || []) items.push({ time: r.time, what: "Revised a sentence", tool: "", extra: "" });
      for (const r of m.rewrites) items.push({ time: r.time, what: r.status === "rewritten" ? "Rewrote a paragraph beside the original" : r.status === "kept" ? "Kept a paragraph as it was" : "Marked a paragraph rewrite not sure", tool: "", extra: "" });
      items.sort((a, b) => String(a.time).localeCompare(String(b.time)));
      const rows = items
        .map(
          (it) =>
            `<tr><td>${date(it.time)}</td><td>${esc(it.what)}${
              it.text
                ? details("What was sent", `<p class="meta">How: ${via(it.via)}. Settings: ${esc(C.settingsLine(it.settings))}.</p>${quote(it.text)}`)
                : ""
            }</td><td>${esc(it.tool)}</td><td>${esc(it.extra)}</td></tr>`
        )
        .join("");
      return `<table><thead><tr><th>When</th><th>What happened</th><th>Tool</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="4" class="empty">Nothing recorded yet.</td></tr>`}</tbody></table>`;
    }

    return function html(m, info = {}) {
      const metaBits = [m.project && `Project: ${m.project}`, m.level && `Level: ${m.level}`, m.subject && `Sport or competition: ${m.subject}`, m.taskType && `Task: ${m.taskType}`].filter(Boolean);
      const dates = [m.created && `Started ${C.fmtDate(m.created)}`, m.updated && `last changed ${C.fmtDate(m.updated)}`].filter(Boolean).join(", ");
      const delta = m.wordsNow - m.wordsFirst;
      const fixedOf = STATUS.reduce((n, k) => n + m.byStatus[k], 0);
      const tiles = [
        tile(num(m.wordsNow), "words now", m.versions.length > 1 ? `${delta >= 0 ? "+" : "−"}${num(Math.abs(delta))} since ${esc(m.versions[0].key)}` : ""),
        tile(num(m.savedVersions), m.savedVersions === 1 ? "version saved" : "versions saved"),
        tile(num(m.sent.length), m.sent.length === 1 ? "question to the coach" : "questions to the coach", m.tools.length ? `${plural(m.tools.length, "tool")}` : ""),
        tile(num(m.feedback.length), m.feedback.length === 1 ? "reply" : "replies", m.summaries ? `${num(m.summaries)} with a short summary` : ""),
        m.reviews.length ? tile(num(m.mistakeCount), "mistakes found", `in ${plural(m.sentencesWithMistakes, "sentence")}, ${plural(m.reviews.length, "review")}`) : "",
        m.reviews.length ? tile(`${num(m.byStatus.fixed)}<small style="display:inline;font-size:1rem"> of ${num(fixedOf)}</small>`, "sentences revised by the writer") : "",
        m.rewrites.length ? tile(num(m.rewrites.filter((r) => r.status === "rewritten").length), "paragraphs rewritten beside the original") : "",
      ].join("");

      const sec = [];
      const toc = [];
      const add = (id, title, body) => {
        toc.push(`<a href="#${id}">${esc(title)}</a>`);
        sec.push(`<section id="${id}"><h2>${esc(title)}</h2>${body}</section>`);
      };

      add(
        "changes",
        "How the draft changed",
        `<p class="lead">Each saved version, its length and how much changed from the one before. Open a row to see the changes word by word.</p>` +
          `<div class="chart"><h3>Words in each version</h3>${wordsChart(m.versions)}</div>` +
          versionsTable(m)
      );

      if (m.reviews.length) {
        const r = m.latestReview;
        add(
          "mistakes",
          "Mistakes found in sentence reviews",
          `<p class="lead">From ${plural(m.reviews.length, "sentence review")} (${esc(r.toolCode)}). The coach named each mistake and explained it; any revised sentence was typed by the writer. Open a paragraph, then a sentence, for the detail.</p>` +
            `<div class="grid2"><div class="chart"><h3>Mistakes by type</h3>${m.byType.length ? hbars(m.byType, "Mistakes by type") : `<p class="empty">None found.</p>`}</div>` +
            `<div class="chart"><h3>What the writer did</h3>${statusChart(m.byStatus) || `<p class="empty">No sentences to act on.</p>`}</div></div>` +
            (m.byParagraph.length ? `<div class="chart" style="margin-top:14px"><h3>Mistakes in each paragraph (latest review, ${date(r.time)})</h3>${paragraphStrip(m.byParagraph, r.id)}<p class="meta">Darker squares have more mistakes. Select one to go to it.</p></div>` : "") +
            `<h3>Each review</h3>` +
            m.reviews
              .slice()
              .reverse()
              .map((x) => reviewBlock(x, x === r))
              .join("")
        );
      }

      const other = m.feedback.filter((f) => f.kind !== "sentence_review");
      if (other.length) {
        const byTool = new Map();
        for (const f of other) {
          const k = f.toolCode || "?";
          if (!byTool.has(k)) byTool.set(k, []);
          byTool.get(k).push(f);
        }
        const summaryNote = m.summaries
          ? ""
          : `<p class="meta">These replies have no short summary at the end, so the report shows the opening of each reply. Open a reply to read all of it.</p>`;
        // Where things stand: the newest short summary from each tool, with its open points.
        const latestByTool = [...byTool.values()].map((list) => list.filter((f) => f.summary).pop()).filter(Boolean);
        const standing = latestByTool.length
          ? `<h3>Where things stand</h3><p class="meta">The newest short summary from each tool.</p><table><thead><tr><th>Tool</th><th>Main point</th><th>Where</th><th>Next step</th><th>Still open</th></tr></thead><tbody>${latestByTool
              .map((f) => {
                const main = (f.summary.lines.find((l) => /^main point$/i.test(l.label)) || {}).value || "";
                return `<tr><td><b>${esc(f.toolCode)}</b><br><span class="meta">${date(f.time)}</span></td><td>${esc(main)}</td><td>${esc(f.summary.where.join(", "))}</td><td>${esc(f.summary.nextStep)}</td><td>${f.summary.openPoints.length ? `<ul style="margin:0;padding-left:18px">${f.summary.openPoints.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "none"}</td></tr>`;
              })
              .join("")}</tbody></table>`
          : "";
        add(
          "feedback",
          "Feedback from the coach",
          `<p class="lead">Every reply the writer saved, grouped by tool, newest first.</p>${summaryNote}${standing}` +
            `<table><thead><tr><th>Tool</th><th class="num">Asked</th><th class="num">Replies</th></tr></thead><tbody>${m.tools
              .map((t) => `<tr><td><b>${esc(t.code)}</b> ${esc(t.title)}</td><td class="num">${num(t.sends)}</td><td class="num">${num(t.replies)}</td></tr>`)
              .join("")}</tbody></table>` +
            [...byTool.entries()]
              .map(([code, list]) => `<h3>${esc(code)} ${esc(list[0].toolTitle)}</h3>` + list.slice().reverse().map(feedbackBlock).join(""))
              .join("")
        );
      }

      if (m.rewrites.length) {
        add(
          "rewrites",
          "Paragraphs rewritten beside the original",
          `<p class="lead">The writer rewrote these paragraphs in their own words, with the original beside them.</p>` +
            m.rewrites
              .map((r) =>
                details(
                  `${date(r.time)}<span class="tag">${esc({ rewritten: "rewritten", kept: "kept as it was", unsure: "not sure" }[r.status] || r.status)}</span><span class="sumline">${esc(short(r.original, 70))}</span>`,
                  r.status === "rewritten" && r.revised ? `<div class="diff">${D.diffHtml(D.diffWords(r.original, r.revised))}</div>` : quote(r.original)
                )
              )
              .join("")
        );
      }

      add("timeline", "Every step", `<p class="lead">Everything recorded for this draft, in time order. Open "What was sent" to see the exact text the coach saw.</p>${timeline(m)}`);

      const how = m.direct
        ? "Some questions were sent by Sports Reporter to an AI service the writer chose; others were copied into the writer's own AI chat."
        : "The writer copied each question into their own AI chat and pasted the reply back.";
      const title = `Analysis report: ${m.title}`;
      return (
        '<!DOCTYPE html>\n<html lang="en-GB"' + (info.theme === "dark" || info.theme === "light" ? ` data-theme="${info.theme}"` : "") + '>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
        `<title>${esc(title)}</title>\n<style>${CSS}</style>\n</head>\n<body>\n` +
        `<header><h1>${esc(title)}</h1>` +
        (metaBits.length ? `<p class="meta">${metaBits.map(esc).join(" · ")}</p>` : "") +
        (dates ? `<p class="meta">${esc(dates)}</p>` : "") +
        (m.practice ? `<div class="note practice">This is a practice draft: made-up writing that came with Sports Reporter, not the writer's own work.</div>` : "") +
        `<div class="tiles">${tiles}</div>` +
        `<div class="note">Made with Sports Reporter, a sports-writing coach that teaches rather than writes. ${esc(how)} Sports Reporter never puts AI text into the draft: every word of it was typed by the writer. This report is built from what Sports Reporter saved on the writer's computer; nothing was sent anywhere to make it.</div>` +
        `<nav class="toc" aria-label="Sections">${toc.join("")}</nav></header>\n` +
        sec.join("\n") +
        `\n<p class="foot">Saved from Sports Reporter${info.appVersion ? " " + esc(info.appVersion) : ""}${info.promptVersion ? `, app prompts v${esc(info.promptVersion)}` : ""}, on ${date(info.now || new Date().toISOString())}. Open any row marked ▸ for more detail; printing shows everything.</p>\n</body>\n</html>\n`
      );
    };
  }

  /* The whole page for one draft. deps: { C, S, D }; info: { markers, now, appVersion, promptVersion,
     defaultLevel, theme }. theme ("light" or "dark") is set only for the copy shown inside Draft Desk;
     a saved page follows the reader's own light or dark setting. */
  function buildReport(piece, deps, info = {}) {
    return make(deps)(analyse(piece, deps, info), info);
  }

  return { analyse, buildReport, summaryOf, withoutSummary, STATUS_LABEL };
});
