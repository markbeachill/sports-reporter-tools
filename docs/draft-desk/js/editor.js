/* Draft Desk editor wrapper.
   Two editors share one small interface (getText, setText, getSelection, applyChange,
   insertText, undo, redo, selectAll, focus, destroy), and the draft is Markdown text in
   both, so every other part of Draft Desk works the same with either:
   - "plain" (Plain text, the default): the vendored CodeMirror 6 bundle (vendor/codemirror-editor.js,
     built from src/draft-desk/editor/). Shows the Markdown marks, dimmed.
   - "word" (Word-like, a trial): the vendored Milkdown bundle (vendor/milkdown-editor.js,
     built from src/draft-desk/milkdown/). Shows bold, headings, tables and footnotes as
     they look, with no marks. Loaded only when chosen in Settings.
   If an editor cannot load, for example on a very old browser or a blocked file, the
   next one is tried: Word-like, then plain text, then a plain textarea. */
(function () {
  "use strict";

  function textareaEditor(parent, options) {
    const ta = document.createElement("textarea");
    ta.className = "dd-textarea";
    ta.value = options.doc || "";
    ta.placeholder = options.placeholder || "";
    ta.setAttribute("aria-label", options.label || "Your draft");
    ta.spellcheck = true;
    parent.appendChild(ta);
    ta.addEventListener("input", () => options.onChange && options.onChange(ta.value));
    const sel = () => options.onSelectionChange && options.onSelectionChange();
    ["select", "keyup", "mouseup", "input"].forEach((ev) => ta.addEventListener(ev, sel));
    const keys = { b: "bold", i: "italic", s: "snapshot" };
    ta.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      let name = !e.altKey && !e.shiftKey ? keys[e.key.toLowerCase()] : null;
      if (e.altKey && ["1", "2", "3"].includes(e.key)) name = "h" + e.key;
      if (e.shiftKey && e.key === "*") name = "bullet";
      if (e.shiftKey && e.key === "&") name = "number";
      if (name && options.onCommand && options.onCommand(name) !== false) e.preventDefault();
    });
    // execCommand("insertText") keeps the browser's own undo history; setRangeText is the fallback.
    const replace = (from, to, text) => {
      ta.focus();
      ta.setSelectionRange(from, to);
      let ok = false;
      try {
        ok = document.execCommand("insertText", false, text);
      } catch (e) {
        ok = false;
      }
      if (!ok) ta.setRangeText(text, from, to, "end");
      if (options.onChange) options.onChange(ta.value);
    };
    return {
      kind: "textarea",
      getText: () => ta.value,
      setText: (t) => {
        ta.value = t;
      },
      getSelection: () => ({ from: ta.selectionStart, to: ta.selectionEnd, text: ta.value.slice(ta.selectionStart, ta.selectionEnd) }),
      applyChange: (c) => {
        replace(c.from, c.to, c.insert);
        ta.setSelectionRange(c.selFrom, c.selTo);
        sel();
      },
      insertText: (text) => replace(ta.selectionStart, ta.selectionEnd, text),
      undo: () => { ta.focus(); document.execCommand("undo"); },
      redo: () => { ta.focus(); document.execCommand("redo"); },
      select: (from, to) => { ta.focus(); ta.setSelectionRange(from, to); sel(); },
      selectAll: () => { ta.focus(); ta.select(); sel(); },
      hasFocus: () => document.activeElement === ta,
      contentDOM: ta,
      focus: () => ta.focus(),
      destroy: () => ta.remove(),
    };
  }

  const KINDS = ["plain", "word"];
  const cleanKind = (kind) => (KINDS.includes(kind) ? kind : "plain");

  async function createEditor(parent, options) {
    if (cleanKind(options && options.kind) === "word") {
      try {
        const mod = await import(new URL("vendor/milkdown-editor.js", document.baseURI).href);
        return await mod.createMilkdownEditor(parent, options);
      } catch (err) {
        console.warn("Sports Reporter: the Word-like editor did not load, using the plain text editor instead.", err);
        parent.innerHTML = "";
      }
    }
    try {
      const url = new URL("vendor/codemirror-editor.js", document.baseURI).href;
      const mod = await import(url);
      return mod.createCodeMirrorEditor(parent, options);
    } catch (err) {
      console.warn("Sports Reporter: CodeMirror did not load, using a plain text box instead.", err);
      return textareaEditor(parent, options);
    }
  }

  window.DraftDeskEditor = { createEditor, textareaEditor, KINDS, cleanKind };
})();
