// Only the public intro page checks GitHub. The editor never calls this endpoint.
// The links start at the last complete release this page was published with (FALLBACK,
// the same as the links in index.html), then move to the newest release on GitHub that has
// the Windows and Linux installers, whatever its tag is called (v0.9.0 or desktop-v0.9.0): js/updates.js.
(function () {
  const U = window.DraftDeskUpdates;
  const FALLBACK = { version: "0.25.0", tag: "desktop-v0.25.0" };
  function platform(nav) {
    const os = nav.userAgentData?.platform || nav.platform || "";
    const ua = nav.userAgent || "";
    if (/Android|iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(os) && nav.maxTouchPoints > 1)) return "";
    if (/^Win/i.test(os) || /Windows NT/i.test(ua)) return "windows";
    // No Mac build during early development: a Mac gets the installation help instead.
    if (/Linux/i.test(os + ua) && !/arm|aarch|CrOS/i.test(os + ua)) return "linux";
    return "";
  }

  function render(found, selected) {
    for (const link of document.querySelectorAll("[data-installer]")) {
      const key = link.dataset.installer || selected;
      if (!U.FILES[key]) continue;
      link.href = U.downloadUrl(found, key);
      link.textContent = "Download for " + U.FILES[key][0] + " · " + found.version;
    }
  }

  const selected = platform(navigator);
  render(FALLBACK, selected);
  fetch(U.RELEASES_API + "?per_page=20", { credentials: "omit", referrerPolicy: "no-referrer" })
    .then((response) => (response.ok ? response.json() : null))
    .then((releases) => {
      const found = U.newestDownload(releases);
      if (found && U.compareVersions(found.version, FALLBACK.version) >= 0) render(found, selected);
    })
    .catch(() => { /* Use the last complete release offline or when rate limited. */ });
})();
