// The desktop downloads appear once a release with both installers has been published.
(async () => {
  const U = window.DraftDeskUpdates;
  try {
    const reply = await fetch(U.RELEASES_API + "?per_page=20", { credentials: "omit", referrerPolicy: "no-referrer" });
    const found = reply.ok ? U.newestDownload(await reply.json()) : null;
    if (!found) return;
    for (const link of document.querySelectorAll("[data-installer]")) {
      const key = link.dataset.installer;
      link.href = U.downloadUrl(found, key);
      link.textContent = `Download for ${U.FILES[key][0]} (${found.version})`;
    }
    document.querySelector("#desktop-ready").hidden = false;
    document.querySelector("#desktop-waiting").hidden = true;
  } catch { /* offline: the page still says how to use the web app */ }
})();
