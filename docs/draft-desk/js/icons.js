/* Draft Desk: line icons for the ribbon and top bar (after ChordMusic's ICONS, by the same
   author). Each is one SVG path on a 24 by 24 grid, drawn in the current colour.
   In app.html a button names its icon with data-icon="name"; apply() puts the drawing in
   front of the button's words when the page starts, so the words stay the button's text.
   Pure apart from apply(); src/draft-desk/test-ui.mjs checks every data-icon has a drawing. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskIcons = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const ICONS = {
    plus: "M12 5v14M5 12h14",
    open: "M3 7h6l2 2h10v10H3zM3 11h18",
    drafts: "M4 5h6v14H4zM14 5h6v14h-6z",
    paragraphs: "M13 4v16M17 4v16M20 4H9.5a4.5 4.5 0 0 0 0 9H13",
    cut: "M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1",
    paste: "M8 4h8v3H8zM6 5H5v16h14V5h-1M9 12h6M9 16h4",
    selectAll: "M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M9 9h6v6H9z",
    save: "M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7",
    word: "M14 3H7v18h10V7zM14 3v4h4M9 12l1 5 2-4 2 4 1-5",
    markdown: "M14 3H7v18h10V7zM14 3v4h4M9 17v-5l2 2 2-2v5",
    backup: "M3 4h18v4H3zM5 8v12h14V8M10 12h4",
    restore: "M14 3H7v18h10V7zM14 3v4h4M12 11v6M9 14l3 3 3-3",
    record: "M5 3h10l4 4v14H5zM15 3v4h4M8 12h8M8 16h6",
    report: "M5 3h10l4 4v14H5zM15 3v4h4M9 18v-4M12 18v-7M15 18v-2",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
    undo: "M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
    redo: "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3",
    focus: "M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5M8 10h8M8 14h8",
    editCopy: "M4 4h16v6H4zM4 14h8M4 18h5M12 20l1-4 6-6 3 3-6 6z",
    beside: "M4 4h7v16H4zM13 4h7v16h-7zM15 8h3M15 12h3M15 16h2M6 8h3M6 12h3M6 16h2",
    compare: "M4 7h12M12 3l4 4-4 4M20 17H8M12 13l-4 4 4 4",
    compareTwo: "M3 4h7v16H3zM14 4h7v16h-7zM5 8h3M16 8h3M5 12h3M16 12h3",
    history: "M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4M12 8v5l3 2",
    list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
    back: "M15 5l-7 7 7 7",
    close: "M4 4h16v16H4zM9 9l6 6M15 9l-6 6",
    prev: "M15 5l-7 7 7 7",
    next: "M9 5l7 7-7 7",
    finish: "M5 12l5 5L20 7",
    gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
    help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01",
    speaker: "M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12",
    speakPara: "M3 9h3l4-3v12l-4-3H3zM14 7h7M14 12h7M14 17h5",
    play: "M7 4l13 8-13 8z",
    pause: "M7 4h4v16H7zM15 4h4v16h-4z",
    stop: "M6 6h12v12H6z",
    practice: "M5 4h11l3 3v13H5zM8 9h8M8 13h5M14 15l2 2 4-4",
    send: "M4 12l16-8-6 16-3-7zM11 13l9-9",
    paste2: "M8 4h8v3H8zM6 5H5v16h14V5h-1M12 10v7M9 14l3 3 3-3",
  };

  function svg(name, size) {
    const d = ICONS[name];
    if (!d) return "";
    return `<svg class="dd-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
  }

  // Large ribbon buttons (.dd-rbb) get a 22px drawing over their words; others 16px beside them.
  function apply(root) {
    for (const el of root.querySelectorAll("[data-icon]")) {
      if (el.querySelector(".dd-icon")) continue;
      const big = el.classList.contains("dd-rbb");
      el.insertAdjacentHTML("afterbegin", svg(el.dataset.icon, big ? 22 : 16));
    }
  }

  return { ICONS, svg, apply };
});
