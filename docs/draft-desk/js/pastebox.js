/* The paste box on the website (Draft Desk intro page, toolkit home page): see js/handoff.js.
   Each <form data-dd-pastebox data-app="…/app.html"> has a textarea, a select for the tool
   (filled here from the handoff choices) and a submit button. Nothing is sent: the text goes
   into this tab's session storage and Draft Desk opens with it. */
(function () {
  "use strict";
  const H = window.DraftDeskHandoff;
  if (!H) return;
  for (const form of document.querySelectorAll("form[data-dd-pastebox]")) {
    const box = form.querySelector("textarea");
    const pick = form.querySelector("select");
    const msg = form.querySelector("[data-dd-pastebox-msg]");
    if (pick && !pick.options.length) {
      for (const c of H.CHOICES) pick.add(new Option(c.label, c.tool));
    }
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      let h;
      try {
        h = H.give(window.sessionStorage, box.value, pick ? pick.value : "");
      } catch (err) {
        h = { error: "This browser blocked Sports Reporter from keeping your text. Open Sports Reporter and paste it into a new draft instead." };
      }
      if (h.error) {
        if (msg) msg.textContent = h.error;
        box.focus();
        return;
      }
      window.location.href = (form.dataset.app || "app.html") + "#start";
    });
  }
})();
