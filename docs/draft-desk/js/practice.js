/* Draft Desk: practice drafts (after ChordMusic's Songbook).

   Made-up pieces of student writing, written for Draft Desk, with the kinds of problem
   students really have: grammar and punctuation slips, writing that describes instead of
   analysing, a muddled structure, wordy style. A student can try each tutor tool on one
   safely, without sending their own assessed work, and a teacher can show how a tool works.
   The same drafts make the UI review and the reply test kit repeatable
   (tools/reply-test-kit, `--student practice:<id>`).

   Rules for a practice draft:
   - Made up for Draft Desk. No real student's work, no real people, no invented references
     or quotations presented as real (a draft may say "one study" vaguely: that is one of its
     weaknesses).
   - UK English, apart from the mistakes that are there on purpose.
   - `lookFor` says what a good tutor should notice. It is for the student to check the
     tutor against afterwards, and for testers. It is never sent to the tutor.
   - Its title starts "Practice:", so it is never mistaken for the student's own work, and
     the AI-use record says it is a practice draft.

   Pure: no DOM. Used by app.js, tested by src/draft-desk/test-core.mjs. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskPractice = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const PRACTICE_PROJECT = "Practice drafts";

  const DRAFTS = [
  {
    "id": "report-late-winner",
    "title": "Practice: Late winner at Marsh Lane (match report)",
    "level": "student",
    "subject": "Football, tenth tier",
    "taskType": "Match report",
    "brief": "400 words for a local news site. Most readers did not see the match.",
    "kind": "Buried drama",
    "about": "The best moment arrives in the last paragraph. For the full analysis, or for one thing to learn.",
    "tools": [
      "SR1",
      "SR2"
    ],
    "lookFor": [
      "the opening gives the score and the table, and the 93rd-minute winner waits until the end",
      "the goalkeeper's return after a year out is mentioned once and never used",
      "stock phrases at the big moments (\"sent the home fans into raptures\")",
      "a fact a reader needs early, that Harwick had ten men, comes late"
    ],
    "text": "Harwick Vale beat Sutton Moor 2-1 on Saturday to move up to eighth in the table with 31 points from 22 games.\n\nIt was a game of two halves at Marsh Lane. Sutton Moor started the brighter of the two sides and took the lead after 19 minutes when Danny Orme gave it 110 per cent to reach a long ball and slotted home.\n\nHarwick grew into the game and drew level before the break. A corner from Lewis Pratt caused chaos in the box and captain Joe Tindall was on hand to bundle the ball over the line from two yards.\n\nThe second half was a scrappy affair with few chances. Harwick keeper Sam Keeley, making his first start in a year after a knee operation, made a good save from Orme on 70 minutes. Both managers made changes. The referee booked four players. Harwick had been down to ten men since the 58th minute, when Pratt was shown a second yellow card.\n\nThen, in the third minute of added time, Keeley's long kick was missed by the Sutton defence and substitute Aaron Finch, 17, on for his debut, lobbed the keeper to send the home fans into raptures.\n\nHarwick manager Carol Dent said: \"It was a good three points and we go again on Tuesday.\" Harwick travel to Penley Town on Tuesday, kick-off 7.45pm."
  },
  {
    "id": "preview-derby",
    "title": "Practice: Saturday's derby (match preview)",
    "level": "student",
    "subject": "Women's football, second tier",
    "taskType": "Match preview",
    "brief": "A preview for the Eastbrook evening paper. Most readers follow Eastbrook.",
    "kind": "Facts left lying",
    "about": "Strong facts sit side by side and are never joined into a reason to watch.",
    "tools": [
      "SR3"
    ],
    "lookFor": [
      "Eastbrook's set-piece record and Northgate's weakness at corners are two paragraphs apart and never connected",
      "Priya Nair faces the coach who released her, and the piece only lists it",
      "several angles are offered and none is chosen",
      "the ending runs out of information instead of leaving a reader waiting for kick-off"
    ],
    "text": "Eastbrook Women host Northgate Women at Fenner Road on Saturday (kick-off 2pm) in the latest round of league fixtures.\n\nEastbrook are third and Northgate are fourth. Two points separate the sides with five games to play. The top two go up.\n\nEastbrook have won three of their last five matches. They have scored 14 goals from corners and free-kicks this season, more than any other side in the division.\n\nMidfielder Priya Nair is expected to start. Nair, 24, was released by Northgate three years ago by Helen Marsh, who is still in charge of the visitors.\n\nNorthgate have drawn their last two games. They have been without centre-back Jo Lund since January and have conceded from a corner in each of their last four away matches.\n\nThe sides drew 1-1 in October. Eastbrook have not beaten Northgate at home since 2019. It promises to be a massive game for both clubs and anything can happen in a derby.\n\nEastbrook head coach Tom Avery said: \"We respect them but we focus on ourselves.\" Tickets are available on the gate, priced at £8 for adults and £3 for under-16s. The forecast is dry."
  },
  {
    "id": "feature-groundsman",
    "title": "Practice: The last groundsman (feature)",
    "level": "student",
    "subject": "Cricket, club game",
    "taskType": "Feature",
    "brief": "A 1,000-word feature for a regional magazine. This is the opening section.",
    "kind": "A subject with no pressure",
    "about": "A warm portrait with a good scene that never says what is at stake.",
    "tools": [
      "SR4"
    ],
    "lookFor": [
      "a strong opening scene that no later paragraph picks up",
      "the lease that runs out in the autumn is the real story, and it is one line",
      "praise from others where the reader needs to see something happen",
      "a large claim about the whole sport with nothing under it"
    ],
    "text": "At ten to six the only sound at Alder Green is a kettle. Walter Pike, 71, drinks his tea standing up, looks at the sky, and goes out to pull the covers off a pitch he has cut by hand since 1983.\n\nPike is the groundsman at Alder Green Cricket Club, which was founded in 1894. The club has four senior teams and a thriving junior section. It plays in the county's third division. The pavilion was rebuilt in 1967 after a fire.\n\n\"Walter is a legend,\" says club secretary Ann Fellowes. \"We couldn't do it without him.\" Captain Ravi Shah agrees. \"He's part of the furniture. A real character.\"\n\nPike started helping at the ground after he left the railway. He is not paid. He uses a mower that is older than most of the first team and he keeps a notebook of the weather. His wife, Maureen, used to do the teas.\n\nThe council's lease on the ground ends in October and has not been renewed.\n\nCricket is a game about time, and people like Pike are the soul of the sport. Up and down the country there are thousands like him. Without them the game would be nothing."
  }
];

  const byId = (id) => DRAFTS.find((d) => d.id === id) || null;

  /* The new draft's fields from a practice draft. Never includes lookFor: that is only
     shown to the student. */
  function draftFields(id) {
    const d = byId(id);
    if (!d) return null;
    return {
      title: d.title,
      text: d.text,
      project: PRACTICE_PROJECT,
      practice: d.id,
      options: { level: d.level, subject: d.subject, taskType: d.taskType, brief: d.brief },
    };
  }

  // The tool to start with: the first of the draft's tools that Draft Desk has.
  function firstTool(id, codes) {
    const d = byId(id);
    if (!d) return "";
    const have = new Set(codes || []);
    return d.tools.find((c) => have.has(c)) || "";
  }

  return { DRAFTS, PRACTICE_PROJECT, byId, draftFields, firstTool };
});
