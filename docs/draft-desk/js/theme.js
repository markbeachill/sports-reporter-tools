/* Draft Desk: light or dark colours (Settings > Screen). Loaded in <head> before the page
   is drawn, so a dark screen never flashes white. The choice is kept on its own key
   ("draftDesk.theme"), so this file never has to read the saved drafts. Screen only:
   downloads, Word files and prompts are never affected. resolve() is pure and tested. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskTheme = api;
})(typeof self !== "undefined" ? self : this, function (root) {
  "use strict";
  const KEY = "sportsReporter.theme";
  const CHOICES = [
    { id: "auto", label: "Follow my computer (light or dark)" },
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
  ];

  // The choice ("auto", "light" or "dark") and whether the computer prefers dark → "light" or "dark".
  function resolve(choice, prefersDark) {
    if (choice === "light" || choice === "dark") return choice;
    return prefersDark ? "dark" : "light";
  }
  function clean(choice) {
    return CHOICES.some((c) => c.id === choice) ? choice : "auto";
  }

  const api = { KEY, CHOICES, resolve, clean };
  const doc = root && root.document;
  if (!doc || !root.localStorage) return api;

  const media = root.matchMedia ? root.matchMedia("(prefers-color-scheme: dark)") : null;
  function read() {
    try { return clean(root.localStorage.getItem(KEY)); } catch (e) { return "auto"; }
  }
  function apply() {
    const choice = read();
    const theme = resolve(choice, !!(media && media.matches));
    doc.documentElement.dataset.theme = theme;
    const desk = root.draftDeskDesktop;
    if (desk && desk.setTheme) desk.setTheme(choice);
    return theme;
  }
  api.get = read;
  api.current = () => doc.documentElement.dataset.theme || "light";
  api.set = (choice) => {
    try { root.localStorage.setItem(KEY, clean(choice)); } catch (e) { /* not kept */ }
    return apply();
  };
  if (media && media.addEventListener) media.addEventListener("change", apply);
  apply();
  return api;
});
