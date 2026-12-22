"""Build the website's pages into docs/ from src/site.

    python scripts/build_site.py          write the pages
    python scripts/build_site.py --check  fail if a committed page is stale or a link is broken

The prompt downloads (docs/prompt-libraries) and the app (docs/draft-desk) have their own builds.
"""
import argparse
import html
import json
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

from chat_page import chat

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "src/site"
DOCS = ROOT / "docs"
REPO = "https://github.com/markbeachill/sports-reporter-tools"
VERSION = json.loads((ROOT / "app/product.json").read_text(encoding="utf-8"))["version"]
LIBRARY = "prompt-libraries/latest/"

NAV = [("tools/", "Tools"), ("examples/", "Examples"), ("how-to/", "How to use"), ("app/", "App"), ("downloads/", "Downloads"),
       ("research/", "Research"), ("about/", "About")]

TOOLS = [
    dict(code="SR1", name="Match Report Analyser", file="sr1_match_report_analyser", old="sr1-match-report-analyser",
         line="See what a reader learns, what they are given to care about and how hard the words work.",
         use="You have a match report and want the full picture.",
         gives="A short verdict and three questions about particular moments in your piece. It judges a wire report as a wire report and a fan piece as a fan piece.",
         more="Say <code>expand</code> for a walk through the report, or <code>full</code> for everything at once."),
    dict(code="SR2", name="Match Report Coach", file="sr2_match_report_coach", old="sr2-match-report-coach",
         line="Newer to match reports? Learn one move that would make yours stronger.",
         use="You are starting out, or you want one thing to work on.",
         gives="One move good sports writers make, why a reader feels the difference, and an idea to try. The example is always from a made-up match.",
         more="It names a bigger issue if there is one, and leaves it for another day."),
    dict(code="SR3", name="Match Preview Analyser", file="sr3_match_preview_analyser", old="sr3-match-preview-analyser",
         line="See whether your preview gives a reader reasons to care before the match.",
         use="You have a preview, from a local colour piece to a section-by-section guide.",
         gives="Which facts are joined to a reason to watch and which are left lying, the angles your piece offers, and three questions.",
         more="Say <code>expand</code> or <code>full</code> for more. It never predicts the result."),
    dict(code="SR4", name="Feature Analysis Tool", file="sr4_feature_analysis_tool", old="sr4-feature-analysis-tool",
         line="See how your feature carries a reader from curiosity to meaning.",
         use="You have a profile, news feature, colour piece or other feature.",
         gives="What the feature promises, where the reader's journey weakens, and one experiment to try.",
         more="Say <code>coach</code> for a beginner version, or <code>expand</code> or <code>full</code> for more."),
]

EXAMPLES = {
    "SR1": ("sr1-late-winner", "Late winner at Marsh Lane",
            "A trainee's match report saves its best moment for the end. The tool shows where the reader is kept waiting, walks through the report, then reads a new opening."),
    "SR2": ("sr2-school-hockey", "A school hockey match",
            "A 15-year-old learns one move, asks the tool to write the opening, and ends up writing it themselves."),
    "SR3": ("sr3-saturdays-derby", "Saturday's derby",
            "A preview has two facts that belong together and never meet. The writer joins them, then asks what to do with everything left over."),
    "SR4": ("sr4-island-ferry", "The 6.10 to the mainland",
            "A feature about an island football club hides its real story. The writer defends the last paragraph, then tries another."),
}

RESEARCH = [
    ("Design notes", "Why the tools work the way they do.", [
        ("srd-01-tutor-design-rationale", "Writing Tutor: Design Rationale", "SRD-01", "Why sports writing needs its own tools, and what AI finds hard about it.", "design-tutor-rationale"),
        ("srd-02-readers-journey", "The Reader's Journey", "SRD-02", "How the match report analysis grew to follow attachment and economy as well as facts.", "design-part2-readers-journey"),
        ("srd-03-important-because-it-isnt", "Important Because It Isn't", "SRD-03", "The idea underneath the project: sport matters because nothing much depends on it.", "design-part3-important-because-it-isnt"),
        ("srd-04-voice", "Voice", "SRD-04", "Reading phrases closely, and when a cliché is a fault.", "design-part4-voice"),
        ("srd-05-teaching-not-coaching", "Teaching, Not Coaching", "SRD-05", "Why beginners get a different tool and not a shorter one.", "design-part5-teaching-not-coaching"),
        ("srd-06-preview-and-social-currency", "The Preview and Social Currency", "SRD-06", "What a preview does for a reader before the match.", "design-part6-preview-and-social-currency"),
    ]),
    ("Evidence", "What was tried while the tools were being designed. These were design trials on a few pieces and the results are provisional.", [
        ("sre-01-sr1-test-log", "SR1 Match Report Analyser: Test Log", "SRE-01", "The trial runs of SR1, what went wrong and what changed.", "sr1-test-log"),
    ]),
    ("Papers", "Working papers, unfinished.", [
        ("srp-01-paper-skeleton", "Important Because It Isn't: Paper Skeleton", "SRP-01", "The outline of an article on attachment, economy and automated match reports.", "paper-skeleton"),
        ("srp-02-previewing-the-unplayed-match", "Previewing the Unplayed Match", "SRP-02", "How the preview tool was built, tried on real previews and corrected.", "previewing-the-unplayed-match"),
    ]),
]


def page(path, title, description, body, scripts=(), hero=False):
    up = "../" * path.count("/")
    links = "".join(
        f'<a href="{up}{href}"{" aria-current=" + chr(34) + "page" + chr(34) if path.startswith(href) else ""}>{label}</a>'
        for href, label in NAV)
    full = title if title.startswith("Sports Reporter") else f"{title} | Sports Reporter Tools"
    tags = "".join(f'<script src="{up}{s}"></script>\n' for s in scripts)
    main = body if hero else f'<div class="page"><div class="wrap">\n{body}\n</div></div>'
    return f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(full)}</title>
<meta name="description" content="{html.escape(description)}">
<link rel="icon" href="{up}draft-desk/css/sports.svg">
<link rel="stylesheet" href="{up}style.css">
</head>
<body>
<a class="skip" href="#main">Skip to the page</a>
<header class="site"><div class="wrap"><a class="brand" href="{up or './'}"><img src="{up}draft-desk/css/sports.svg" width="32" height="32" alt="">Sports Reporter Tools</a><nav class="main" aria-label="Main">{links}</nav></div></header>
<main id="main">
{main}
</main>
<footer><div class="wrap">Sports Reporter Tools by Mark Beachill. From the same family as <a href="https://markbeachill.github.io/tutorprompts/">TutorPrompts</a>, <a href="https://markbeachill.github.io/reflectivewriter/">Reflective Writer</a> and <a href="https://markbeachill.github.io/writing-doctor/">Writing Doctor</a>. <a href="https://markbeachill.github.io/tutorprompts/family/">Compare</a> <a href="{REPO}">Source on GitHub</a></div></footer>
{tags}</body>
</html>
"""


def redirect(path, target, title):
    """A page left at an old address. The part after # is kept."""
    link = "../" * path.count("/") + target
    return f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<title>{html.escape(title)} has moved | Sports Reporter Tools</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="https://markbeachill.github.io/sports-reporter-tools/{target}">
<script>location.replace("{link}" + ({json.dumps('#' in target)} ? "" : location.hash));</script>
<meta http-equiv="refresh" content="1; url={link}">
</head>
<body><p>This page has moved to <a href="{link}">{html.escape(title)}</a>.</p></body>
</html>
"""


def pastebox(up, label="Paste your match report, preview or feature"):
    return f"""<form class="dd-pastebox" data-dd-pastebox data-app="{up}draft-desk/app.html">
<label for="paste">{label}</label>
<textarea id="paste"></textarea>
<label for="pick">What is it?</label>
<select id="pick"></select>
<p class="row"><button class="btn" type="submit">Open in Sports Reporter</button> <span class="dd-pastebox-msg" data-dd-pastebox-msg role="status"></span></p>
<p class="small">Your piece stays in this browser. Nothing is sent until you choose to send it to an AI.</p>
</form>"""


PASTE = ("draft-desk/js/handoff.js", "draft-desk/js/pastebox.js")


def pages():
    out = {}
    tool_list = "".join(
        f'<li><h3><span class="code">{t["code"]}</span> <a href="tools/#{t["code"].lower()}">{t["name"]}</a></h3><p>{t["line"]}</p></li>' for t in TOOLS)
    out["index.html"] = page("index.html", "Sports Reporter Tools: see your piece as a reader does",
        "Four AI tools that show sports writers how a match report, preview or feature works on a reader. They analyse and teach. You write.", f"""<section class="hero"><div class="wrap"><div>
<h1>See your piece as a reader does</h1>
<p class="lead">Four AI tools that show you what a match report, preview or feature does to the person reading it: where it grips, where it loses them, and why.</p>
<p class="lead">They ask questions and teach. Every word of the piece stays yours.</p>
</div>{pastebox("")}</div></section>
<section><div class="wrap"><h2>Four tools, one piece at a time</h2>
<ul class="tools">{tool_list}</ul></div></section>
<section><div class="wrap"><h2>Three ways to use them</h2>
<table><tbody>
<tr><th scope="row">In the app</th><td>Write, ask and revise in one place, with the feedback beside your draft. It opens in your browser and uses your own AI chat. <a href="app/">See the app</a></td></tr>
<tr><th scope="row">As a library</th><td>Upload one file to an AI chat and choose a tool from the menu. <a href="downloads/">Download the library</a></td></tr>
<tr><th scope="row">One tool</th><td>Copy a single prompt into any AI chat. <a href="tools/">Copy a prompt</a></td></tr>
</tbody></table></div></section>
<section><div class="wrap"><h2>What they will not do</h2>
<p>They do not write or polish your piece, check facts or results, or tell you which angle was right. They read only what is on the page, so they cannot know a club's history or last week's score unless you wrote it down. AI makes mistakes, so weigh what it says against your own reading.</p>
<p>The ideas behind the tools, the trial runs and the working papers are in <a href="research/">Research</a>.</p></div></section>""", PASTE, hero=True)

    sections = "".join(f"""<section class="tool" id="{t['code'].lower()}">
<h2><span class="code">{t['code']}</span> {t['name']}</h2>
<p>{t['line']}</p>
<p><strong>Use it when:</strong> {t['use']}</p>
<p><strong>What you get:</strong> {t['gives']}</p>
<p>{t['more']}</p>
<p><a href="../examples/{EXAMPLES[t['code']][0]}.html">See a real chat with this tool</a></p>
<p class="row"><button class="btn" type="button" data-copy="../{LIBRARY}single-tools/{t['file']}.md">Copy the prompt</button> <a class="btn alt" href="../{LIBRARY}single-tools/{t['file']}.md" download>Download</a> <span class="small" role="status"></span></p>
</section>""" for t in TOOLS)
    out["tools/index.html"] = page("tools/index.html", "Tools", "The four Sports Reporter tools: two for match reports, one for previews and one for features.", f"""<h1>Tools</h1>
<p class="lead">Each tool reads one complete piece and does one job. Not sure between the first two? Start with the Coach.</p>
{sections}""", ("copy.js",))

    items = "".join(f'<li><h3><span class="code">{t["code"]}</span> <a href="{EXAMPLES[t["code"]][0]}.html">{EXAMPLES[t["code"]][1]}</a></h3><p>{EXAMPLES[t["code"]][2]}</p></li>' for t in TOOLS)
    out["examples/index.html"] = page("examples/index.html", "Examples", "A real AI chat with each of the four Sports Reporter tools, unedited.", f"""<h1>Examples</h1>
<p class="lead">One real chat with each tool, so you can see what you would get before you paste in your own piece.</p>
<ul class="tools wide">{items}</ul>
<h2>How these were made</h2>
<p>The pieces, people and matches are made up, and the writer in each chat was played by a second AI. The tool's replies are real. They came from Claude Opus 5.6 on 22 December 2026, using library version 1.0, and nothing has been edited. Each chat was run once. Another AI, or the same one on another day, will say something different.</p>
<p>The <a href="{REPO}/tree/main/testing">full transcripts and test cards</a> are on GitHub. <a href="../about/#tested">What the chats showed</a></p>""")
    for t in TOOLS:
        slug, title, line = EXAMPLES[t["code"]]
        record = (ROOT / "testing/records" / f"{slug}.md").read_text(encoding="utf-8")
        out[f"examples/{slug}.html"] = page(f"examples/{slug}.html", f"{t['code']} example: {title}", line, f"""<p class="small"><a href="./">Examples</a> · {t['code']} {t['name']}</p>
<h1>{title}</h1>
<p class="lead">{line}</p>
<p class="small">The piece is made up and the writer was played by a second AI. The tool's replies are from a real chat with Claude Opus 5.6 on 22 December 2026, using library version 1.0, and have not been edited. The opening menu is left out.</p>
{chat(record, "Writer", t["name"])}
<p class="row"><a class="btn" href="../tools/#{t['code'].lower()}">Use this tool</a> <a class="btn alt" href="./">More examples</a></p>""")

    out["how-to/index.html"] = page("how-to/index.html", "How to use the tools", "Use Sports Reporter in the app, as a library in an AI chat, or one prompt at a time.", f"""<h1>How to use the tools</h1>
<h2>In the app</h2>
<ol><li><a href="../draft-desk/app.html">Open Sports Reporter</a> and paste your piece, or pick a made-up practice piece.</li>
<li>Choose <strong>Ask coach</strong>, then a tool. Copy the prompt into your own AI chat.</li>
<li>Copy the reply, choose <strong>Paste reply</strong> and save it. It stays beside your draft while you revise.</li></ol>
<p>The <a href="../draft-desk/guide.html">app guide</a> covers the rest.</p>
<h2>As a library in an AI chat</h2>
<ol><li>Download <a href="../{LIBRARY}sports_reporter_library.md" download>the library</a> and upload it to a new chat in ChatGPT, Claude, Gemini, Copilot or another AI tool.</li>
<li>Type <code>prompt</code>. A menu appears.</li>
<li>Choose a tool and paste one complete piece.</li></ol>
<h2>One tool at a time</h2>
<p>On a free plan, or for one job, <a href="../tools/">copy a single prompt</a> instead. Paste it into a new chat, then paste your piece.</p>
<h2>Asking for more</h2>
<table><thead><tr><th>Type</th><th>What happens</th></tr></thead><tbody>
<tr><td><code>expand</code></td><td>SR1, SR3 and SR4 walk through the piece section by section.</td></tr>
<tr><td><code>full</code></td><td>The same tools show the whole analysis at once.</td></tr>
<tr><td><code>coach</code></td><td>SR4 gives a beginner version: one thing to learn.</td></tr>
<tr><td><code>help</code></td><td>In the library, explains the last feedback in plainer words.</td></tr>
<tr><td><code>prompt</code></td><td>In the library, goes back to the menu.</td></tr></tbody></table>
<h2>Good habits</h2>
<ul><li>Give it the whole piece. A tool reading half a report will think the rest is missing.</li>
<li>Answer the questions yourself before you revise. They point at particular moments and leave the fix to you.</li>
<li>Leave out confidential material and anything that could identify a source who needs protecting.</li>
<li>Follow your newsroom or course rules on AI. The app keeps a record of how you used it, which you can show an editor or teacher.</li></ul>""")

    out["app/index.html"] = page("app/index.html", "The Sports Reporter app", "Write your match report, preview or feature, ask an AI coach how it works on a reader, and revise with the feedback beside your draft.", f"""<h1>The Sports Reporter app</h1>
<p class="lead">Write on the left, read the feedback on the right, and make every change yourself.</p>
<p class="row"><a class="btn" href="../draft-desk/app.html">Open Sports Reporter</a> <a class="btn alt" href="../draft-desk/app.html#practice">Try a practice piece</a> <a href="../draft-desk/guide.html">Read the guide</a></p>
<figure class="wide"><img src="../img/app-feedback.png" width="1366" height="820" alt="The app with a made-up match report on the left and the coach's feedback on the right."><figcaption>Feedback beside the draft. The report is made up.</figcaption></figure>
<h2 id="screens">See the screens</h2>
<div class="screens">
<figure><a href="../img/screen-choose.png"><img src="../img/screen-choose.png" width="1280" height="720" loading="lazy" alt="The list of tools beside a match report."></a><figcaption>Choose the tool for your piece.</figcaption></figure>
<figure><a href="../img/screen-send.png"><img src="../img/screen-send.png" width="1280" height="720" loading="lazy" alt="Buttons to copy the prompt or open an AI chat."></a><figcaption>Send it to your own AI chat.</figcaption></figure>
<figure><a href="../img/screen-history.png"><img src="../img/screen-history.png" width="1280" height="720" loading="lazy" alt="A list of saved versions, what was sent and the feedback."></a><figcaption>Look back at each version and what the coach said.</figcaption></figure>
</div>
<p>The pieces in these pictures are made up. <a href="https://markbeachill.github.io/ui-review/ui-review/sports-reporter/">See every screen</a></p>
<h2>What it does</h2>
<ul><li>Builds the prompt for the tool you choose, with your piece in it. You paste it into your own AI chat, or let the app send it if you sign in or add your own key in Settings. <a href="../draft-desk/how-to-use-ai.html">Which should I choose?</a></li>
<li>Keeps each reply with the version of the draft it was about.</li>
<li>Saves versions, compares them and lets you go back.</li>
<li>Opens and downloads Word files.</li>
<li>Keeps a record of how you used AI.</li></ul>
<p>It never puts AI text into your draft. Your drafts are saved in your browser on this computer, so back them up from the drafts page.</p>
<h2>Start with your own piece</h2>
<div>{pastebox("../")}</div>
<h2 id="desktop">On your desktop</h2>
<div id="desktop-ready" hidden><p>The same app, installed on your computer. It can back up to a folder you choose.</p>
<p class="row"><a class="btn" data-installer="windows" href="{REPO}/releases">Windows</a> <a class="btn alt" data-installer="linux" href="{REPO}/releases">Linux</a></p>
<p class="small">The installers are unsigned, so Windows may ask you to confirm. On Linux, make the file executable before you open it.</p></div>
<p id="desktop-waiting">There is no desktop download yet. The web app does the same job in your browser.</p>""",
        (*PASTE, "draft-desk/js/updates.js", "desktop.js"))

    rows = "".join(f'<tr><td><span class="code">{t["code"]}</span> {t["name"]}</td><td><a href="../{LIBRARY}single-tools/{t["file"]}.md" download>Download</a></td></tr>' for t in TOOLS)
    out["downloads/index.html"] = page("downloads/index.html", "Downloads", "Download the Sports Reporter prompt library, a single tool, or all of them in one ZIP.", f"""<h1>Downloads</h1>
<p class="lead">Plain Markdown files that work in any AI chat that accepts an upload or a long message.</p>
<h2>The library</h2>
<p>All four tools with a menu. Upload it and type <code>prompt</code>.</p>
<p class="row"><a class="btn" href="../{LIBRARY}sports_reporter_library.md" download>Download the library</a> <a class="btn alt" href="../{LIBRARY}sports_reporter_prompts.zip" download>Everything in one ZIP</a></p>
<h2>Single tools</h2>
<table><tbody>{rows}</tbody></table>
<h2>The app</h2>
<p>Nothing to download: <a href="../draft-desk/app.html">open it in your browser</a>. Desktop versions are on <a href="../app/#desktop">the app page</a>.</p>""")

    groups = ""
    for heading, intro, items in RESEARCH:
        lis = "".join(f'<li><h3><a href="{slug}.html">{html.escape(title)}</a></h3><p>{html.escape(line)} <span class="small">{code}</span></p></li>' for slug, title, code, line, _old in items)
        groups += f'<h2>{heading}</h2><p>{intro}</p><ul class="tools wide">{lis}</ul>'
    out["research/index.html"] = page("research/index.html", "Research", "The design notes, trial runs and working papers behind the Sports Reporter tools.", f"""<h1>Research</h1>
<p class="lead">The thinking behind the tools, kept as it was written in 2026. You don't need any of it to use them.</p>
{groups}
<h2>Benchmark</h2><p>A plan for testing the tools across AI models: a scoring rubric, templates and a comparison grid. No results have been recorded in it. <a href="{REPO}/tree/main/archive/2026-06/source/benchmark">See it on GitHub</a></p>
<h2>Originals</h2><p>The Word documents and first versions of the prompts are in <a href="{REPO}/tree/main/archive/2026-06">the archive on GitHub</a>. The boxed notes and tables, which the first web pages left out, are back in these.</p>""")
    for _heading, _intro, items in RESEARCH:
        for slug, title, code, line, _old in items:
            text = (SITE / "research" / f"{slug}.html").read_text(encoding="utf-8").strip()
            out[f"research/{slug}.html"] = page(f"research/{slug}.html", title, line,
                f'<p class="small"><a href="./">Research</a> · {code}</p>\n<h1>{html.escape(title)}</h1>\n<article class="research">\n{text}\n</article>')

    out["about/index.html"] = page("about/index.html", "About", "Who makes the Sports Reporter tools, how far they have been tested and what has changed.", f"""<h1>About</h1>
<p class="lead">Sports Reporter Tools is a set of AI prompts, and an app to use them in, made by Mark Beachill for people learning to write about sport.</p>
<h2>The idea</h2>
<p>AI can turn out fluent match copy. That is little use to someone learning the craft, and fluent is often the problem. These tools work the other way round: you write, and the AI shows you how the piece lands. A writer who can see that can fix it.</p>
<h2 id="tested">How far it has been tested</h2>
<p>SR1 and SR3 were tried on a small number of real pieces while they were being designed, and changed as a result. The <a href="../research/">Research</a> pages have the details.</p>
<p>In December 2026 each tool had <a href="../examples/">one full chat</a> with Claude Opus 5.6, using made-up pieces. A different AI then marked the chats against <a href="{REPO}/blob/main/testing/test-cards.md">test cards</a>. No tool wrote the piece or predicted a result, and they found nearly all the faults planted in the texts. There were two weak spots. SR2's made-up example was close enough to the writer's own match that the writer borrowed its sentence pattern. SR3 phrased a couple of its points so neatly that they could be lifted into the preview.</p>
<p>That is one run on one AI. None has had a full test across AI models, so treat what they say as one reader's view.</p>
<h2>The family</h2>
<p>The app is built on Draft Desk, from <a href="https://markbeachill.github.io/tutorprompts/">TutorPrompts</a>, which helps students with academic writing. <a href="https://markbeachill.github.io/reflectivewriter/">Reflective Writer</a> is for reflective reports and <a href="https://markbeachill.github.io/writing-doctor/">Writing Doctor</a> is for work writing. <a href="https://markbeachill.github.io/tutorprompts/family/">Compare the tools in the family</a>.</p>
<h2>What has changed</h2>
<p><strong>22 December 2026.</strong> Each tool now has an example from a real chat. The app arrived. It is now version {VERSION}, which explains the ways to use AI and which to choose. The four prompts now come as one library with a menu, with their wording unchanged. The design notes and papers moved to Research, and old links still lead to them.</p>
<p><strong>June 2026.</strong> The first four tools and their design notes.</p>""")

    # Old addresses.
    for t in TOOLS:
        out[t["old"] + ".html"] = redirect(t["old"] + ".html", "tools/#" + t["code"].lower(), t["name"])
    for _heading, _intro, items in RESEARCH:
        for slug, title, _code, _line, old in items:
            for name in (slug, old):
                out[name + ".html"] = redirect(name + ".html", f"research/{slug}.html", title)
    out["style.css"] = (SITE / "style.css").read_text(encoding="utf-8")
    for script in ("copy.js", "desktop.js"):
        out[script] = (SITE / script).read_text(encoding="utf-8")
    # The prompts' first addresses keep working and always hold the current text.
    for t in TOOLS:
        out[f"prompts/{t['old']}.md"] = (DOCS / LIBRARY / "single-tools" / f"{t['file']}.md").read_text(encoding="utf-8")
    return out


def broken_links(out):
    """Local links and # targets on every page, including the app's guide."""
    bad = []
    texts = {k: v for k, v in out.items() if k.endswith(".html")}
    for name in ("draft-desk/guide.html", "draft-desk/how-to-use-ai.html"):
        texts[name] = (DOCS / name).read_text(encoding="utf-8")
    for name, text in texts.items():
        for link in re.findall(r'(?:href|src|data-copy|data-app)="([^"]+)"', text):
            url = urlparse(link)
            if url.scheme or url.netloc:
                continue
            target = (DOCS / name).parent / unquote(url.path) if url.path else DOCS / name
            if link.endswith("/") or target.is_dir():
                target = target / "index.html"
            target = target.resolve()
            key = target.relative_to(DOCS).as_posix() if target.is_relative_to(DOCS) else ""
            if key not in out and not target.is_file():
                bad.append(f"{name}: {link}")
            elif url.fragment and key != "draft-desk/app.html" and f'id="{url.fragment}"' not in (texts.get(key) or ""):
                bad.append(f"{name}: no #{url.fragment} in {key}")
    return bad


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    out = pages()
    stale = [name for name, text in out.items() if not (DOCS / name).is_file() or (DOCS / name).read_bytes() != text.encode()]
    if args.check and stale:
        sys.exit("Stale pages, run scripts/build_site.py:\n" + "\n".join(stale))
    for name in stale:
        (DOCS / name).parent.mkdir(parents=True, exist_ok=True)
        (DOCS / name).write_bytes(out[name].encode())
    bad = broken_links(out)
    if bad:
        sys.exit("Broken links:\n" + "\n".join(bad))
    print(f"{len(out)} files, {len(stale)} written, links OK")


if __name__ == "__main__":
    main()
