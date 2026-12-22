# For AI assistants

Read README.md first.

- Edit prompts in `src/prompt-library/`, then run `python scripts/build_prompt_libraries.py` and commit the built downloads too. Never edit `docs/prompt-libraries/` by hand.
- Each SR tool is self-contained and carries its own rules. `shared/` only says how the tools sit together. Don't move rules out of a tool, or bring in TutorPrompts' student rules, without Mark's agreement.
- Changing what a tool teaches, allows or refuses needs Mark's agreement first. `scripts/test_library.py` fails if a tool's wording drifts from the archived original. When Mark approves a change, remove that tool from its list.
- `docs/draft-desk/` and `docs/prompt-libraries/app/` come from `scripts/build_app.py`. The editor's code lives in TutorPrompts: fix it there, then move the commit in `app/product.json`. Only Sports Reporter's own words and settings belong in `app/`.
- Text between `<!-- LIBRARY ONLY -->` labels is left out of the app's prompts. When the app's wrapping changes, update `project-docs/app-prompt-changes.md`.
- Website pages come from `scripts/build_site.py` and `src/site/`. Old addresses are redirects there; keep them.
- The app never puts AI text into the writer's piece.
- For a new prompt release, change `release.yml`. Leave earlier `docs/prompt-libraries/v…/` folders as they are.
- `scripts/prompt_engine.py`, `compose.py` and `test_prompt_engine.py` are pinned copies. Change them in prompt-platform, then run its `vendor.py --install` on this repository.
- To see the current screens cheaply, read https://markbeachill.github.io/ui-review/ui-review/sports-reporter/screens.txt.
- Read `LABELS.md` before changing names or labels, or the screen review in `tools/label-review` (a pinned copy: change it in desktop-platform).
- `archive/` is history. Don't edit it or build from it.
- Example pages come from the saved chats in `testing/records/`. Never edit a record. To replace one, run a new chat from `testing/test-cards.md`, save it in the same form, then change its entry in `EXAMPLES` in `scripts/build_site.py`, and the model, date and library version it states.
