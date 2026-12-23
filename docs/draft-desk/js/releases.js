// Draft Desk releases are independent of the toolkit and tutor prompt versions.
// Add new entries at the top. The same notes appear on the website and in Settings.
// Rules (after ChordMusic's changelog; src/draft-desk/test-release.mjs checks them):
// - every release has an entry, and the top one is desktop/package.json's version;
// - headline: what's new in plain words for students, under 80 characters, not a list of
//   code changes. A release of only fixes and small changes is minor: true, with a headline
//   that starts "Minor updates:" (for example "Minor updates: fixes and small changes"),
//   and is shown greyed;
// - date: "14 December 2026"; changes: one line each, saying what the student can now do.
window.DraftDeskReleases = [
  {
    "version": "0.3.1",
    "tag": "desktop-v0.3.1",
    "date": "23 December 2026",
    "minor": true,
    "headline": "Minor updates: the downloaded voice stops less often",
    "changes": [
      "The downloaded voice now gets several sentences ready ahead, so it pauses less between them. In the desktop app it also uses more of your computer's power, so it is quicker.",
      "Choose a voice no longer tells you how to add Windows' Narrator voices. Windows does not let Sports Reporter or most browsers use them."
    ]
  },
  {
    "version": "0.3.0",
    "tag": "desktop-v0.3.0",
    "date": "23 December 2026",
    "minor": false,
    "headline": "Hear the coach's feedback read aloud",
    "changes": [
      "Every reply under Feedback has a Play button that reads it to you. Press Pause to stop, and Play to carry on.",
      "Settings has a Read aloud section, near the top, for the voice, the speed, and downloading or removing the voice that runs on your computer.",
      "Choose a voice opens a box with every type of voice you have: how natural it sounds, how fast it starts and whether your text is sent. Preview a voice before you choose it.",
      "While a downloaded voice gets ready, Read aloud shows that it is working."
    ]
  },
  {
    "version": "0.2.0",
    "tag": "desktop-v0.2.0",
    "date": "22 December 2026",
    "minor": false,
    "headline": "Help with choosing how to use AI",
    "changes": [
      "How to use AI is now the first section in Settings.",
      "Its Help button opens a page that explains the choices, says which suits you, and links to each AI service."
    ]
  },
  {
    "version": "0.1.0",
    "tag": "desktop-v0.1.0",
    "date": "22 December 2026",
    "minor": false,
    "headline": "Write, ask the coach and revise in one place",
    "changes": [
      "Choose one of the four Sports Reporter tools, send your piece to your own AI chat, and keep the feedback beside your draft.",
      "Start with a made-up match report, preview or feature if you want to try a tool first.",
      "Your drafts stay on your computer. Every change to them is yours."
    ]
  }
];

for (const label of document.querySelectorAll("[data-dd-version]")) {
  label.textContent = "v" + window.DraftDeskReleases[0].version;
}
for (const host of document.querySelectorAll("[data-dd-changes]")) {
  for (const release of window.DraftDeskReleases) {
    const heading = document.createElement("h3");
    heading.textContent = "Sports Reporter " + release.version + " · " + release.headline;
    if (release.minor) heading.style.opacity = "0.7";
    const date = document.createElement("p");
    date.innerHTML = "<em></em>";
    date.firstChild.textContent = release.date;
    const list = document.createElement("ul");
    for (const change of release.changes) {
      const item = document.createElement("li");
      item.textContent = change;
      list.append(item);
    }
    host.append(heading, date, list);
  }
}
