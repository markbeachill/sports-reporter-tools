# For AI assistants

Read README.md first.

- Edit prompts in `src/prompt-library/`, then run `python scripts/build_prompt_libraries.py` and commit the built downloads too. Never edit `docs/prompt-libraries/` by hand.
- Each SR tool is self-contained and carries its own rules. `shared/` only says how the tools sit together. Don't move rules out of a tool, or bring in TutorPrompts' student rules, without Mark's agreement.
- Changing what a tool teaches, allows or refuses needs Mark's agreement first. `scripts/test_library.py` fails if a tool's wording drifts from the archived original. When Mark approves a change, remove that tool from its list.
- For a new release, change `release.yml`. Leave earlier `docs/prompt-libraries/v…/` folders as they are.
- `scripts/prompt_engine.py`, `compose.py` and `test_prompt_engine.py` are pinned copies. Change them in prompt-platform, then run its `vendor.py --install` on this repository.
- `archive/` is history. Don't edit it or build from it.
