// Sports Reporter's settings for the Draft Desk builder (tools/product-app in TutorPrompts).
// Run it through scripts/build_app.py, which also builds the prompts and labels it needs.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import practice from "./practice.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const product = JSON.parse(readFileSync(join(here, "product.json"), "utf8"));
const REPO = "markbeachill/sports-reporter-tools";
const SITE = "https://markbeachill.github.io/sports-reporter-tools/";
const UPSTREAM_SITE = "https://markbeachill.github.io/tutorprompts/";
const DESKTOP = "Sports Reporter Desktop";

// In order: the longer phrases first, so the short words cannot break them.
const words = [
  ["Draft Desk website", "Sports Reporter website"],
  ["Draft Desk (AI Personal Tutor Toolkit)", "Sports Reporter"],
  ["Draft Desk (pilot) | AI Personal Tutor Toolkit", "Sports Reporter | Writing app"],
  [" from the AI Personal Tutor Toolkit", ""],
  ["AI Personal Tutor Toolkit", "Sports Reporter Tools"],
  ["Draft Desk", "Sports Reporter"],
  ["the course, module or assignment this draft belongs to", "the publication, season or course this draft belongs to"],
  ["The course, module or assignment this draft belongs to", "The publication, season or course this draft belongs to"],
  ["For example, History module 2", "For example, Eastbrook 2026-27"],
  ["For example, Essay 2: attendance and timetables", "For example, Eastbrook v Northgate report"],
  ["For example, nursing or history", "For example, women's football, League Two"],
  ["For example, I'm not sure my argument is clear", "For example, I'm not sure the opening grabs a reader"],
  ["Made-up writing with the kinds of problem students often have, at GCSE, A level and university level.", "A made-up match report, preview and feature, with faults put there on purpose."],
  ["Follow your course rules on AI use. Do not include names or private information in what you send.", "Follow your newsroom or course rules on AI use. Leave out confidential material and the names of sources who need protecting."],
  ["Follow your course rules on AI use.", "Follow your newsroom or course rules on AI use."],
  ["These options are meant for adults, or for younger students with a parent's or guardian's agreement.", "These options are meant for adults, or for younger writers with a parent's or guardian's agreement."],
  ["Assignment brief", "Brief"],
  ["Paste the question or brief.", "Paste the brief: the publication, the length, the reader."],
  ["same academic level", "the ideas stay the same"],
  ["Ask the tutor", "Ask the coach"],
  ["Ask tutor", "Ask coach"],
  ["a parent or teacher", "a parent, teacher or editor"],
  ["send to a teacher or", "send to an editor or teacher, or"],
  ["send to your teacher", "send to your editor or teacher"],
  ["you or your teacher", "you, your editor or your teacher"],
  ["What a good tutor should notice", "What to look for"],
  ["Each says what a good tutor should notice, so you can check the tutor afterwards.", "Each says what to look for, so you can check the coach afterwards."],
  ["the student or a teacher", "the writer or a teacher"],
  ["a writing tutor that teaches rather than writes", "a sports-writing coach that teaches rather than writes"],
  ["Tutor tool", "Tool"],
  ["tutor tool", "tool"],
  ["a tutor prompt", "a coaching prompt"],
  ["The tutor reviews long inputs only in part; around 300 to 800 words works best, and free AI plans may struggle.", "Free AI plans may cut a long reply off. If that happens, ask it to continue."],
  ["Tutor prompts", "Prompts"],
  ["tutor prompts", "prompts"],
  ["Student", "Writer"],
  ["student", "writer"],
  ["Tutor", "Coach"],
  ["tutor", "coach"],
];

const levels = [
  { id: "new", label: "New to sports writing", about: "Newsroom words explained the first time they come up." },
  { id: "student", label: "Journalism student", about: "Newsroom words used freely, with why each point matters to a reader." },
  { id: "reporter", label: "Working reporter", about: "Brief, with no need to explain newsroom words." },
];

const releases = [
  {
    version: product.version,
    tag: "desktop-v" + product.version,
    date: product.released,
    minor: true,
    headline: "Minor updates: the downloaded voice stops less often",
    changes: [
      "The downloaded voice now gets several sentences ready ahead, so it pauses less between them. In the desktop app it also uses more of your computer's power, so it is quicker.",
      "Choose a voice no longer tells you how to add Windows' Narrator voices. Windows does not let Sports Reporter or most browsers use them.",
    ],
  },
  {
    version: "0.3.0",
    tag: "desktop-v0.3.0",
    date: "23 December 2026",
    minor: false,
    headline: "Hear the coach's feedback read aloud",
    changes: [
      "Every reply under Feedback has a Play button that reads it to you. Press Pause to stop, and Play to carry on.",
      "Settings has a Read aloud section, near the top, for the voice, the speed, and downloading or removing the voice that runs on your computer.",
      "Choose a voice opens a box with every type of voice you have: how natural it sounds, how fast it starts and whether your text is sent. Preview a voice before you choose it.",
      "While a downloaded voice gets ready, Read aloud shows that it is working.",
    ],
  },
  {
    version: "0.2.0",
    tag: "desktop-v0.2.0",
    date: "22 December 2026",
    minor: false,
    headline: "Help with choosing how to use AI",
    changes: [
      "How to use AI is now the first section in Settings.",
      "Its Help button opens a page that explains the choices, says which suits you, and links to each AI service.",
    ],
  },
  {
    version: "0.1.0",
    tag: "desktop-v0.1.0",
    date: "22 December 2026",
    minor: false,
    headline: "Write, ask the coach and revise in one place",
    changes: [
      "Choose one of the four Sports Reporter tools, send your piece to your own AI chat, and keep the feedback beside your draft.",
      "Start with a made-up match report, preview or feature if you want to try a tool first.",
      "Your drafts stay on your computer. Every change to them is yours.",
    ],
  },
];

export default {
  web: join(root, "docs"),
  name: [["Draft Desk", "Sports Reporter"]],
  words,
  links: [
    [UPSTREAM_SITE + "draft-desk/", SITE + "app/"],
    [UPSTREAM_SITE, SITE],
    ["https://github.com/markbeachill/tutorprompts", "https://github.com/" + REPO],
  ],
  replace: { "js/catalogue.js": join(root, ".build/catalogue.js") },
  pages: { "how-to-use-ai.html": join(here, "how-to-use-ai.html") },
  add: {
    "css/sports.css": join(here, "sports.css"),
    "css/sports.svg": join(here, "sports.svg"),
    "guide.html": join(here, "guide.html"),
    "index.html": join(here, "folder-index.html"),
  },
  files: {
    "app.html": {
      patches: [
        ["</head>", '<link rel="icon" href="css/sports.svg"/>\n<link rel="stylesheet" href="css/sports.css"/>\n</head>'],
        ['<header class="dd-bar">', '<header class="dd-bar">\n  <img class="sr-mark" src="css/sports.svg" width="28" height="28" alt=""/>'],
        [
          "<option>Essay</option>\n              <option>Report</option>\n              <option>Reflection</option>\n              <option>Dissertation chapter</option>\n              <option>Proposal</option>",
          "<option>Match report</option>\n              <option>Match preview</option>\n              <option>Feature</option>\n              <option>Column</option>",
        ],
        ["<label>Subject\n", "<label>Sport or competition\n"],
        ["<label>Task type\n", "<label>Kind of piece\n"],
        ["<label>Level\n            <select id=\"dd-level\">", "<label>You are\n            <select id=\"dd-level\">"],
        ["<label>Level\n          <select id=\"dd-def-level\">", "<label>You are\n          <select id=\"dd-def-level\">"],
        ["The tutor prompts come from the <strong>AI Personal Tutor Toolkit</strong> by Mark Beachill.", "The coaching prompts are <strong>Sports Reporter Tools</strong> by Mark Beachill. The editor is <strong>Draft\u00a0Desk</strong>, from the same family."],
        ['<a href="../download/">download the prompt libraries</a>', '<a href="../downloads/">download the prompts</a>'],
      ],
    },
    "js/identity.js": { strings: { "tutor-desktop": "sports-reporter-desktop", "tutor-web": "sports-reporter-web" } },
    "js/core.js": {
      constants: { LEVELS: levels, DEFAULT_LEVEL: "student", OLD_LEVELS: {} },
      strings: { Student: "Writer", Tutor: "Coach" },
    },
    "js/practice.js": { constants: { DRAFTS: practice } },
    "js/handoff.js": {
      strings: { "draftDesk.handoff": "sportsReporter.handoff" },
      constants: {
        CHOICES: [
          { tool: "SR1", label: "A match report: show me how it works on a reader" },
          { tool: "SR2", label: "A match report: teach me one thing to improve" },
          { tool: "SR3", label: "A match preview" },
          { tool: "SR4", label: "A feature" },
        ],
      },
      words: [["Paste a paragraph of your writing first.", "Paste your piece first."]],
    },
    // The family's sites share one web address, so each app needs its own storage names.
    "js/store.js": {
      strings: {
        "draftDesk.v1": "sportsReporter.v1",
        "draftDesk.pending": "sportsReporter.pending",
        "draftDesk.unreadable": "sportsReporter.unreadable",
        "draftDesk.moved": "sportsReporter.moved",
        "draft-desk": "sports-reporter",
      },
    },
    "js/archive.js": { strings: { "draft-desk-backup-staging": "sports-reporter-backup-staging" } },
    "js/theme.js": { strings: { "draftDesk.theme": "sportsReporter.theme" } },
    "js/connect.js": { strings: { "draftDesk.keys.v1": "sportsReporter.keys.v1", "draftDesk.openrouterSignIn": "sportsReporter.openrouterSignIn" } },
    "js/app.js": {
      strings: {
        "dd-paste-choice": "sr-paste-choice",
        "dd-local-diagnostics": "sr-local-diagnostics",
        "draft-desk.log": "sports-reporter.log",
        "draft-desk-backup": "sports-reporter-backup",
        "draft-desk-": "sports-reporter-",
        Subject: "Sport or competition",
        Task: "Kind of piece",
        Level: "You are",
        Tutor: "Coach",
      },
      words: [["=== DRAFT DESK SHORT", "=== SPORTS REPORTER SHORT"], ["=== END DRAFT DESK SHORT", "=== END SPORTS REPORTER SHORT"], ["The paragraph from the website", "The piece from the website"], ["Your paragraph is a new draft", "Your piece is a new draft"]],
    },
    "js/report.js": { words: [["Subject: ", "Sport or competition: "]] },
    "js/updates.js": { strings: { "markbeachill/tutorprompts": REPO, "Draft-Desk-": "Sports-Reporter-" } },
    "js/releases.js": { constants: { "window.DraftDeskReleases": releases } },
  },
  desktop: {
    out: join(root, ".build/app"),
    name: DESKTOP,
    icon: join(here, "sports.png"),
    files: {
      "main.js": {
        strings: { "draft-desk/": "app/", "Draft-Desk": "Sports-Reporter" },
        words: [["dd-tool-WT9", "dd-tool-SR3"]],
      },
      "ai-bridge.js": { strings: { "draft-desk.log": "sports-reporter.log" } },
      "libraries.js": {},
      "scripts/smoke.mjs": {},
    },
    package: {
      name: "sports-reporter",
      productName: DESKTOP,
      desktopName: "sports-reporter.desktop",
      version: product.version,
      description: "Sports Reporter: write, ask your own AI chat how your piece works on a reader, and revise with the feedback beside your draft.",
      author: "Mark Beachill",
      homepage: SITE,
      repository: { url: `https://github.com/${REPO}.git` },
      build: {
        appId: "io.github.markbeachill.sportsreporter",
        productName: DESKTOP,
        copyright: "Sports Reporter Tools",
        artifactName: "Sports-Reporter-${version}-${os}-${arch}.${ext}",
        nsis: { shortcutName: DESKTOP },
      },
    },
  },
};
