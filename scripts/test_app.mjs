// Opens the built app in Chromium and walks one piece through it: every tool, both kinds of
// prompt, a pasted reply and the record. Nothing is sent to an AI.
//   node scripts/test_app.mjs [folder for screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const docs = join(dirname(fileURLToPath(import.meta.url)), "../docs");
const shots = process.argv[2];
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png" };
const server = createServer((req, res) => {
  let file = normalize(join(docs, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (file.endsWith("/")) file = join(file, "index.html");
  if (!file.startsWith(docs) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 820 }, permissions: ["clipboard-read", "clipboard-write"], deviceScaleFactor: shots ? 2 : 1 });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const shot = async (name) => shots && page.screenshot({ path: join(shots, name + ".png") });

  // Draft Desk's saved work on the same web address must never be read or changed.
  await page.goto(base + "draft-desk/css/sports.svg");
  await page.evaluate(() => localStorage.setItem("draftDesk.v1", '{"sentinel":true}'));

  await page.goto(base + "draft-desk/app.html#practice");
  await page.waitForSelector("#dd-practice-list button");
  assert.equal(await page.title(), "Sports Reporter | Sports Reporter Tools");
  assert.equal(await page.locator(".dd-home-name").textContent(), "Sports Reporter");
  await shot("practice");
  await page.locator("#dd-practice-list button").first().click();
  await page.waitForFunction(() => document.querySelector("#dd-tab-ask").getAttribute("aria-selected") === "true");

  // The four tools, in order, with plain names and their family headings.
  await page.locator('[data-step="1"]').click();
  assert.deepEqual(await page.locator(".dd-tool .dd-code").allTextContents(), ["SR1", "SR2", "SR3", "SR4"]);
  assert.deepEqual(await page.locator(".dd-tool-family").allTextContents(), ["Match reports", "Previews", "Features"]);
  await shot("tools");

  for (const code of ["SR2", "SR3", "SR4", "SR1"]) {
    await page.locator('[data-step="1"]').click();
    await page.locator("#dd-tool-" + code).check();
    await page.locator("#dd-wiz-next").click();
    assert.ok(await page.locator('input[name="dd-scope"][value="whole"]').isChecked(), code + " reads the whole piece");
    await page.locator("#dd-wiz-next").click();
    await page.locator("#dd-wiz-next").click();
    await page.locator("#dd-copy").click();
    await page.waitForFunction(() => /Copied/.test(document.querySelector("#dd-send-status").textContent));
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(prompt, new RegExp("Tool for this session:\\*\\* " + code));
    assert.match(prompt, /Harwick Vale beat Sutton Moor/);
    assert.match(prompt, /- Writer: Journalism student\./);
    assert.match(prompt, /- Sport or competition: Football, tenth tier/);
    assert.doesNotMatch(prompt, /\[\[|<!-- OPTION|<!-- DELIVERY|LIBRARY ONLY|Draft Desk|DRAFT DESK|Introduce yourself first/);
  }
  await shot("send");

  // A pasted summary is recognised, and nothing from it reaches the draft.
  const before = await page.locator(".cm-content").textContent();
  await page.locator("#dd-tab-paste").click();
  await page.locator("#dd-paste-text").fill(
    "=== SPORTS REPORTER SUMMARY ===\nTool: SR1 — Match Report Analyser\nPrompt version: v1.0\nWhat we worked on: a match report on a late win\n\n" +
      "Main points from the coach:\n1. The late winner is the moment a reader would tell a friend about, and it arrives near the end.\n2. The opening spends its first line on the league table.\n3. The keeper's year out is mentioned once and never paid off.\n\nWhat the writer tried:\nNothing yet\n\nNext steps for the writer:\n- Decide which moment is still live for someone who already knows the score.\n\n" +
      "Note: This summary is the AI coach's own account of the conversation.\n=== END SPORTS REPORTER SUMMARY ==="
  );
  await shot("paste");
  await page.getByRole("button", { name: "Save feedback" }).click();
  await page.waitForFunction(() => /still live/.test(document.querySelector("#dd-feedback-list").textContent));
  assert.match(await page.locator("#dd-feedback-list").textContent(), /summary/i);
  assert.equal(await page.locator(".cm-content").textContent(), before);
  await shot("feedback");

  // Reading a summary, a short summary and the record, with this app's own words.
  const read = await page.evaluate(() => {
    const C = window.DraftDeskCore, P = window.DRAFT_DESK_PROMPTS;
    const short = "Good.\n\n=== SPORTS REPORTER SHORT SUMMARY ===\nTool: SR1\nWorked on: the whole piece\nMain point: The winner is buried.\nWhere: P5\nNext step: Look at the last paragraph.\nOpen points: none\nWriter's attempt: none yet\nCoach unsure about: the table\n=== END SPORTS REPORTER SHORT SUMMARY ===";
    const s = C.parseShortSummary(short, P.markers);
    return {
      s,
      kinds: P.tools.map((t) => [t.template, t.templates.direct].map((x) => C.checkTemplate(x, P.fill_ins).length)),
      record: C.buildRecordMarkdown({ title: "T", text: "a", steps: [{ type: "feedback", kind: "feedback", text: "x", time: "2026-12-22", via: { provider: "openai", model: "m" } }] }),
      collector: C.collectorPrompt({ toolCode: "SR1", toolTitle: "T", id: "s1" }),
    };
  });
  assert.equal(read.s.unsure, "the table");
  assert.equal(read.s.mainPoint, "The winner is buried.");
  assert.deepEqual(read.kinds.flat(), Array(8).fill(0));
  assert.match(read.record, /Made with Sports Reporter/);
  assert.match(read.record, /Received directly from OpenAI \(m\)/);
  assert.match(read.collector, /### Turn 1 - Student/);

  // The paste box hands a piece to the tool the writer picked.
  await page.evaluate(() => {
    const h = DraftDeskHandoff.give(sessionStorage, "Rovers won 2-0 in the rain at Fold Park.", "SR2");
    if (h.error) throw Error(h.error);
  });
  await page.goto(base + "draft-desk/guide.html");
  await page.goto(base + "draft-desk/app.html#start");
  await page.waitForFunction(() => /Rovers won/.test(document.querySelector(".cm-content")?.textContent || ""));
  assert.match(await page.locator("#dd-wiz-where").textContent(), /SR2/);

  await page.locator("#dd-tab-options").click();
  await shot("options");
  await page.locator("#dd-help-btn").click();
  await page.locator("#dd-about-open").click();
  assert.match(await page.locator("#dd-about").textContent(), /About Sports Reporter/);
  await shot("about");

  // Its own storage: after a reload the drafts are there, and Draft Desk's are untouched.
  await page.goto(base + "draft-desk/app.html");
  await page.waitForFunction(() => /Rovers won/.test(document.querySelector(".cm-content")?.textContent || ""));
  const stored = await page.evaluate(async () => ({ theirs: localStorage.getItem("draftDesk.v1"), names: (await indexedDB.databases()).map((d) => d.name) }));
  assert.equal(stored.theirs, '{"sentinel":true}');
  assert.deepEqual(stored.names, ["sports-reporter"]);
  assert.deepEqual(errors, []);
  console.log("The app opens, runs all four tools, reads replies and keeps its own drafts");
} finally {
  await browser.close();
  server.close();
}
