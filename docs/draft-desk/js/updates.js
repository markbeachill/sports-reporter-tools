/* Draft Desk: versions and new releases (after ChordMusic's src/app-updates.js).

   Pure: no DOM and no network. Used by
   - About Draft Desk > Check for new versions (js/app.js; the desktop app asks GitHub
     through desktop/main.js, which loads this file from its copy of the web files);
   - the intro page's download links (js/downloads.js), which pick the newest release
     that has the Windows and Linux installers
     (the Mac build is paused during early development).
   A release's tag may be "v0.9.0" or "desktop-v0.9.0": both mean version 0.9.0.
   Tested by src/draft-desk/test-release.mjs. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskUpdates = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const REPO = "markbeachill/sports-reporter-tools";
  const RELEASES_API = "https://api.github.com/repos/" + REPO + "/releases";
  const LATEST_API = RELEASES_API + "/latest";
  const DOWNLOAD_PAGE = "https://markbeachill.github.io/sports-reporter-tools/app/#desktop";
  const FILES = {
    windows: ["Windows", "win-x64.exe"],
    linux: ["Linux", "linux-x86_64.AppImage"],
  };

  /** "v0.9.0", "desktop-v0.9.0" or "0.9.0" -> [0, 9, 0]; null when it isn't a version */
  function parseVersion(text) {
    const m = /^\s*(?:desktop-)?v?(\d+)\.(\d+)\.(\d+)\s*$/.exec(String(text || ""));
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }
  /** "desktop-v0.9.0" -> "0.9.0" ("" when it isn't a version) */
  function versionFromTag(tag) {
    const v = parseVersion(tag);
    return v ? v.join(".") : "";
  }
  /** -1, 0 or 1, as a is older, the same or newer than b (null when either isn't a version) */
  function compareVersions(a, b) {
    const x = parseVersion(a);
    const y = parseVersion(b);
    if (!x || !y) return null;
    for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  }
  function assetName(version, key) {
    return "Sports-Reporter-" + version + "-" + FILES[key][1];
  }
  /** A GitHub release (its JSON) -> its version, if it is published and has every installer */
  function completeRelease(release) {
    if (!release || release.draft || release.prerelease) return "";
    const version = versionFromTag(release.tag_name);
    if (!version) return "";
    const names = new Set((release.assets || []).map((a) => a && a.name));
    return Object.keys(FILES).every((k) => names.has(assetName(version, k))) ? version : "";
  }
  /** GitHub's list of releases -> the newest complete one, as { version, tag }, or null */
  function newestDownload(releases) {
    let best = null;
    for (const r of Array.isArray(releases) ? releases : []) {
      const version = completeRelease(r);
      if (version && (!best || compareVersions(version, best.version) === 1)) best = { version, tag: String(r.tag_name) };
    }
    return best;
  }
  function downloadUrl(found, key) {
    return "https://github.com/" + REPO + "/releases/download/" + encodeURIComponent(found.tag) + "/" + assetName(found.version, key);
  }
  /** The version running and GitHub's newest release (or newestDownload's answer) -> what to say */
  function versionCheck(current, latest) {
    const v = latest && latest.version ? latest.version : versionFromTag(latest && latest.tag_name);
    if (!v) return { ok: false, current, message: "Couldn’t find the newest version just now. Try again later, or look on the website." };
    const order = compareVersions(current, v);
    if (order === -1) return { ok: true, newer: true, current, latest: v, url: DOWNLOAD_PAGE, message: "Sports Reporter " + v + " is out (you have " + current + ")." };
    return { ok: true, newer: false, current, latest: v, message: "You have the newest version (" + current + ")." };
  }

  return { REPO, RELEASES_API, LATEST_API, DOWNLOAD_PAGE, FILES, parseVersion, versionFromTag, compareVersions, assetName, completeRelease, newestDownload, downloadUrl, versionCheck };
});
