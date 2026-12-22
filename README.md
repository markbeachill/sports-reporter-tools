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

## Use the prompts

Download [the library with a menu](docs/prompt-libraries/latest/sports_reporter_library.md) or a [single tool](docs/prompt-libraries/latest/single-tools/), and upload it to an AI chat. Type `prompt` in the library to see the menu.

## Where things are

| Folder | What it is |
| --- | --- |
| `src/prompt-library/` | The prompts and their menu. Edit here. |
| `scripts/` | The build and its checks, with a pinned copy of the shared [prompt-platform](https://github.com/markbeachill/prompt-platform) |
| `docs/prompt-libraries/` | Built downloads. `latest/` is current and each `v…/` folder is a fixed release. |
| `docs/` (the rest) | The website, still in its original form |
| `archive/` | The original prompts, design notes, papers, test log and site build |

## Build and check

Python 3.12 or later. Nothing to install.

    python scripts/build_prompt_libraries.py
    python scripts/build_prompt_libraries.py --check
    python scripts/test_library.py
    python scripts/test_prompt_engine.py
