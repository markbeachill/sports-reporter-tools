/* Draft Desk: Read aloud (after ChordMusic's karaoke).

   The computer reads the student's own draft back to them, one sentence at a time, and the
   reading view highlights the sentence being read. It uses the browser's own speech
   (speechSynthesis): no AI, and Draft Desk sends nothing. Voices marked as online by the
   system (localService false, such as some of Chrome's "Google" voices and Edge's "Natural"
   voices) may send the text to the browser maker's speech service, so Draft Desk prefers
   voices on this computer and labels the others "online". The student can also download a
   built-in voice (Kokoro, js/builtin-voice.js) that runs on this computer and sounds natural.

   This file is the pure part: the sentences to read and their places in the draft, the
   words to say, which voice to use and the speeds. The screen part is in app.js
   ("read aloud"). No DOM: tested by src/draft-desk/test-core.mjs. */
(function (root, factory) {
  const api = factory(root.DraftDeskSentences || (typeof require === "function" ? require("./sentences.js") : null));
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskSpeech = api;
})(typeof self !== "undefined" ? self : this, function (S) {
  "use strict";

  const RATES = [
    { value: 0.6, label: "Very slow" },
    { value: 0.8, label: "Slow" },
    { value: 1, label: "Normal" },
    { value: 1.2, label: "Quick" },
    { value: 1.45, label: "Very quick" },
  ];
  const cleanRate = (r) => (RATES.some((x) => x.value === Number(r)) ? Number(r) : 1);

  // The language tag for each English the student can choose (Options, English).
  const LANGS = { "UK English": "en-GB", "US English": "en-US", "Canadian English": "en-CA", "Australian English": "en-AU" };

  /* What to say for a piece of draft text: the words without Markdown marks. */
  function sayable(text) {
    return String(text || "")
      .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+|\[\^[^\]\s]+\]:\s*)+/gm, "")
      .replace(/\[\^[^\]\s]+\]/g, "")
      .replace(/\[picture(?::[^\]\n]*)?\]/g, "")
      .replace(/<\/?(?:sup|sub)>/gi, "")
      .replace(/\\([\\`*_{}[\]()#+\-.!|<>~^])/g, "$1")
      .replace(/(\*\*|__)(?=\S)(.+?\S)\1/g, "$2")
      .replace(/(^|[^*_\w])([*_])(?=\S)([^*_\n]+?\S)\2(?![*_\w])/g, "$1$3")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* The sentences to read, in order, with their places in the draft:
     [{i, start, end, text, say, para}]. Headings and list items are sentences of their own.
     para counts blocks separated by blank lines, from 1. */
  function units(text) {
    const src = String(text || "");
    const out = [];
    for (const s of S.splitDraftSentences(src)) {
      const say = sayable(s.text);
      if (!/[\p{L}\d]/u.test(say)) continue;
      const before = src.slice(0, s.start);
      const para = (before.match(/\n[ \t]*(?:\n[ \t]*)+/g) || []).length + 1;
      out.push({ i: out.length, start: s.start, end: s.end, text: s.text, say, para });
    }
    // Number paragraphs 1, 2, 3 … in the order they appear, whatever blank lines there are.
    let last = null;
    let n = 0;
    for (const u of out) {
      if (u.para !== last) {
        n++;
        last = u.para;
      }
      u.para = n;
    }
    return out;
  }

  /* The sentence to start from for a cursor at offset: the one it is in, or the next one. */
  function startAt(list, offset) {
    if (!list.length) return -1;
    const pos = Math.max(0, Number(offset) || 0);
    const inside = list.findIndex((u) => pos >= u.start && pos <= u.end);
    if (inside !== -1) return inside;
    const next = list.findIndex((u) => u.start >= pos);
    return next === -1 ? list.length - 1 : next;
  }

  /* The sentences of the paragraph at offset: [first, last] indexes. */
  function paragraphRange(list, offset) {
    const i = startAt(list, offset);
    if (i === -1) return null;
    const p = list[i].para;
    let a = i;
    let b = i;
    while (a > 0 && list[a - 1].para === p) a--;
    while (b < list.length - 1 && list[b + 1].para === p) b++;
    return [a, b];
  }

  /* The built-in voice's speakers (Kokoro), best first. British English uses the British
     speakers, US and Canadian English the American ones, Australian English the British ones. */
  const BUILTIN = {
    gb: [
      { id: "bf_emma", name: "Emma" },
      { id: "bm_george", name: "George" },
      { id: "bf_isabella", name: "Isabella" },
      { id: "bm_fable", name: "Fable" },
    ],
    us: [
      { id: "af_heart", name: "Heart" },
      { id: "af_bella", name: "Bella" },
      { id: "am_michael", name: "Michael" },
      { id: "am_fenrir", name: "Fenrir" },
    ],
  };
  const BUILTIN_PREFIX = "builtin:";
  const GROUPS = {
    builtin: "Built-in voices (on this computer)",
    local: "On this computer",
    natural: "Natural voices (online)",
    online: "Other online voices",
  };

  /* The built-in speakers for an English, as voice choices. */
  function builtinVoices(english) {
    const want = LANGS[english] || "en-GB";
    const set = want === "en-US" || want === "en-CA" ? BUILTIN.us : BUILTIN.gb;
    const lang = set === BUILTIN.us ? "en-US" : "en-GB";
    return set.map((b) => ({ name: BUILTIN_PREFIX + b.id, label: `${b.name} (built-in)`, lang, kind: "builtin", online: false, id: b.id, voice: null }));
  }

  /* The voices worth offering for an English. With opts.builtin (the built-in voice is on this
     computer) its speakers come first; then, for the student's English before other Englishes:
     voices on this computer, natural online voices (Edge's "Microsoft … Online (Natural)",
     which sound like Word's Read Aloud), other online voices; then by name.
     Each is {name, label, lang, kind, online, voice}; kind is builtin, local, natural or online. */
  function voiceChoices(voices, english, opts) {
    const want = (LANGS[english] || "en-GB").toLowerCase();
    const rank = { builtin: 0, local: 1, natural: 2, online: 3 };
    const list = (voices || [])
      .filter((v) => v && /^en([-_]|$)/i.test(v.lang || ""))
      .map((v) => {
        const online = v.localService === false;
        const kind = !online ? "local" : /\bnatural\b/i.test(v.name || "") ? "natural" : "online";
        return { name: v.name, label: v.name + (online ? " (online)" : ""), lang: v.lang, kind, online, voice: v };
      });
    const score = (c) => (c.kind === "builtin" || c.lang.replace("_", "-").toLowerCase() === want ? 0 : 4) + rank[c.kind];
    const sorted = list.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
    return (opts && opts.builtin ? builtinVoices(english) : []).concat(sorted);
  }

  /* The voice to use: the one the student chose if it is still there, otherwise the best
     choice (the built-in voice if it is on this computer, otherwise a voice on this computer,
     in their English). A built-in speaker chosen for another English becomes the first
     speaker for this one. null when there is no English voice. */
  function pickVoice(voices, english, chosen, opts) {
    const list = voiceChoices(voices, english, opts);
    const builtinChosen = typeof chosen === "string" && chosen.startsWith(BUILTIN_PREFIX);
    return (
      (chosen && list.find((c) => c.name === chosen)) ||
      (builtinChosen && list.find((c) => c.kind === "builtin")) ||
      list[0] ||
      null
    );
  }

  /* A tip under the voice when a better voice is there to choose: a basic voice on this
     computer is reading and the browser also has natural voices. "" otherwise. */
  function voiceTip(list, chosen) {
    if (!chosen || chosen.kind !== "local") return "";
    if (!(list || []).some((c) => c.kind === "natural")) return "";
    return "This browser also has natural voices that sound like Word's Read Aloud. They are online: choose Better voices… under Voice.";
  }

  /* "Sentence 3 of 12 (paragraph 2)". */
  function where(list, i) {
    const u = list[i];
    if (!u) return "";
    return `Sentence ${i + 1} of ${list.length} (paragraph ${u.para})`;
  }

  return { RATES, LANGS, BUILTIN, GROUPS, cleanRate, sayable, units, startAt, paragraphRange, builtinVoices, voiceChoices, pickVoice, voiceTip, where };
});
