/* Draft Desk: how a draft looks on screen (font, size, line spacing, width).
   Display only: it never changes the student's text or the prompt. No DOM, so it can be
   tested with Node. Loaded in the browser as window.DraftDeskLayout. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskLayout = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const FONTS = [
    { id: "serif", label: "Serif (like a book)", css: 'Georgia, "Iowan Old Style", "Times New Roman", serif' },
    { id: "sans", label: "Sans serif", css: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif' },
    // Atkinson Hyperlegible Next comes with Draft Desk (fonts/, SIL Open Font Licence), so it looks the same on every computer.
    { id: "readable", label: "Easy to read (Atkinson Hyperlegible)", css: '"Atkinson Hyperlegible Next", Verdana, Tahoma, "Trebuchet MS", sans-serif' },
    { id: "mono", label: "Monospace", css: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace' },
  ];
  const SPACINGS = [
    { id: 1.3, label: "Compact" },
    { id: 1.5, label: "1.5" },
    { id: 1.75, label: "Comfortable" },
    { id: 2, label: "Double" },
    { id: 2.4, label: "Extra" },
  ];
  const WIDTHS = [
    { id: "narrow", label: "Narrow", measure: "60ch", box: "760px" },
    { id: "medium", label: "Medium", measure: "74ch", box: "900px" },
    { id: "wide", label: "Wide", measure: "100ch", box: "1200px" },
    { id: "full", label: "Full width", measure: "none", box: "none" },
  ];
  const SIZES = [80, 90, 100, 110, 125, 150, 175, 200];
  const DEFAULT = { font: "serif", size: 100, spacing: 1.75, width: "medium" };
  // The feedback panel's own style, for "the draft like the feedback".
  const FEEDBACK_STYLE = { font: "sans", size: 95, spacing: 1.55, width: "medium" };

  function clean(l) {
    const out = {};
    if (!l || typeof l !== "object") return out;
    if (FONTS.some((f) => f.id === l.font)) out.font = l.font;
    if (SIZES.includes(Number(l.size))) out.size = Number(l.size);
    if (SPACINGS.some((s) => s.id === Number(l.spacing))) out.spacing = Number(l.spacing);
    if (WIDTHS.some((w) => w.id === l.width)) out.width = l.width;
    return out;
  }

  /* The layout in use: the draft's own choices over the student's defaults over the built-in. */
  function effective(defaults, override) {
    return Object.assign({}, DEFAULT, clean(defaults), clean(override));
  }

  function step(size, dir) {
    const i = SIZES.indexOf(Number(size));
    const j = Math.min(SIZES.length - 1, Math.max(0, (i < 0 ? SIZES.indexOf(100) : i) + dir));
    return SIZES[j];
  }

  /* CSS custom properties for a layout. Base font size is 1.04rem at 100%. */
  function cssVars(l) {
    const e = effective({}, l);
    const f = FONTS.find((x) => x.id === e.font);
    const w = WIDTHS.find((x) => x.id === e.width);
    return {
      "--dd-font": f.css,
      "--dd-fs": ((1.04 * e.size) / 100).toFixed(3) + "rem",
      "--dd-lh": String(e.spacing),
      "--dd-measure": w.measure,
      "--dd-box": w.box,
    };
  }

  return { FONTS, SPACINGS, WIDTHS, SIZES, DEFAULT, FEEDBACK_STYLE, clean, effective, step, cssVars };
});
