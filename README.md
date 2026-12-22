# Sports Reporter Tools

Prompts that show sports writers how their writing works on a reader. They analyse and teach. They don't write the piece.

**Live site:** https://markbeachill.github.io/sports-reporter-tools/

Part of the same family as [TutorPrompts](https://github.com/markbeachill/tutorprompts), [Reflective Writer](https://github.com/markbeachill/reflectivewriter) and [Writing Doctor](https://github.com/markbeachill/writing-doctor).

| Tool | For |
| --- | --- |
| SR1 Match Report Analyser | A full analysis of a match report |
| SR2 Match Report Coach | One thing to learn from a match report, for beginners |
| SR3 Match Preview Analyser | A match preview |
| SR4 Feature Analysis Tool | A feature |

## Use them

- [Open the app](https://markbeachill.github.io/sports-reporter-tools/draft-desk/app.html) to write, ask and revise in one place.
- Download [the library with a menu](docs/prompt-libraries/latest/sports_reporter_library.md) or a [single tool](docs/prompt-libraries/latest/single-tools/), and upload it to an AI chat. Type `prompt` in the library to see the menu.

## Where things are

| Folder | What it is |
| --- | --- |
| `src/prompt-library/` | The prompts, their menu and the app's wrapping (`pack-sections/app/`). Edit here. |
| `src/product.labels.json` | The tool names the app shows |
| `src/site/` | The website's stylesheet, scripts and research pages |
| `app/` | What makes Draft Desk into Sports Reporter: names, words, colours, practice pieces, guide and version |
| `scripts/` | The builds and their checks, with a pinned copy of the shared [prompt-platform](https://github.com/markbeachill/prompt-platform) |
| `tools/label-review/` | Takes the pictures for [UI Review](https://markbeachill.github.io/ui-review/). See [LABELS.md](LABELS.md). |
| `testing/` | [Test cards](testing/test-cards.md) for the four tools and saved chats. The website's example pages are built from `testing/records/`. |
| `docs/` | Everything published. All of it is built, apart from `docs/img/`. |
| `project-docs/` | Notes for maintainers, including [how the app's prompts differ from the library](project-docs/app-prompt-changes.md) |
| `archive/` | The original prompts, design notes, papers, test log and site build |

## Build and check

Python 3.12 or later. The library and site need nothing else:

    python scripts/build_prompt_libraries.py
    python scripts/test_library.py
    python scripts/test_prompt_engine.py
    python scripts/build_site.py

The app also needs Node 22 and a checkout of [TutorPrompts](https://github.com/markbeachill/tutorprompts) at the commit in `app/product.json`:

    npm ci --prefix ../tutorprompts/tools/product-app
    python scripts/build_app.py ../tutorprompts
    node scripts/test_app.mjs

The last one needs Playwright. The app's prompts are built from the same tool files as the library, so run both builds after changing a prompt.

## Release the desktop app

1. Set the version and date in `app/product.json`, rebuild the app and site, and merge.
2. Publish a GitHub release tagged `desktop-v<version>`. The installers are built and attached to it, and the website's download buttons appear by themselves.
