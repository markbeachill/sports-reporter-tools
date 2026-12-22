# Review wording across applications

In a product checkout on Windows, double-click **tools/label-review/Review.cmd**. Use Node 22 or later, Python 3.10 or later and installed Edge or Chrome. The first run installs a pinned Playwright Core dependency in the review folder. Set DD_BROWSER to select a Chromium executable. The launcher prepares the journal templates if applicable. The laptop gallery opens in **Label review/index.html**. Keep the folder together.

## For a developer or AI assistant

Work from a product repository root. The shared source lives in desktop-platform under tools/label-review. Each product supplies product.json here with synthetic writing and scripted responses. A product whose app has its own storage name gives it as `store`. `examples` gives a tool its own piece. Keep all example text fictional. Each screen uses an isolated browser context. The runner fulfils app requests from local assets and blocks other destinations. It does not launch native windows, exercise installers, send prompts or use real accounts. It exercises the desktop renderer using simulated local storage. Retain the native smoke tests and TutorPrompts' full tools/ui-review suite.

1. Read LABELS.md. Run `python tools/label-review/map.py --find "app-name"` or search for a phrase, tool code or ID. The map lists the owning source, value, purpose, policy, references and review scene IDs for each app. A literal scan adds path, line and column for configured site, editor and build sources, including comments and fallbacks. Generated pages may be evidence of use. Trace them back to the builder before editing. A search does not inspect personal data, template bundles or every published page.
2. Install the capture dependency once with `npm ci --prefix tools/label-review --ignore-scripts`. Prepare the product as described in LABELS.md. Capture before editing with `node tools/label-review/run.mjs --out "Label review/before"`.
3. Edit src/product.labels.json. Keep choice IDs, ordering, codes, profile paths and protocol fields stable. Tool focus is prompt input. Changes to it need a separate behaviour review. Template bodies are protected. Do not substitute into saved writing, feedback, history or templates. If a requested key has no mapped capture, inspect its use and add a scene. A catalogue entry alone does not prove a control uses it.
4. Rebuild using the product instructions. Run `python tools/label-review/map.py --check` and the product tests. The check compares the compiled catalogue, shared code checksums and every released app prompt body against review.lock.json. Investigate drift. Never refresh a lock just to pass a test. Approved updates to the common runner must be copied from a reviewed desktop-platform revision, compared across products and tested before updating the file hashes.
5. Use `node tools/label-review/run.mjs --before "Label review/before" --out "Label review/after"`. Add `--label app-name` to select planned screens and dependent labels, or `--scene home` for one checkpoint. Use `--size all` for desktop, laptop, ipad and dark, or choose one size on both runs. Dark requests the dark colour scheme where supported. The screenshots are browser viewports, not physical devices.
6. Open index.html and inspect the screenshots, including text clipping, readability and whether an action does what its name suggests. The gallery distinguishes changed image bytes from failed checks. Dates, focus and rendering can cause differences. Text matches are substring evidence in page text and accessible attributes, including off-screen controls. They do not establish that a string is visible in the picture. The JSON report includes the resolved map, each question, text, errors and matching keys. Export notes before moving the gallery. Browser storage for local files varies.

If a screen fails, the command returns a failure code and the report identifies the failed step. Filtered runs default to Label review/selection. Use separate output folders for comparisons. Keep reports local. Updating a screenshot does not publish it or change the application.

The scene design, dimensions, fictional draft records, correction protocol and review questions build on the Draft Desk review suite. The original 50 scenes, guide captures and editable working examples remain available in TutorPrompts.

## Local files and failure recovery

Run these from the product root. For the first run use the launcher or add --local so the review dependency is installed and Reflective Desktop templates are prepared. On Windows double-click Review-UI.cmd at the repository root. Review.cmd is the same entry point inside tools/label-review.

    Review-UI.cmd
    Review-UI.cmd --size all
    Review-UI.cmd --scene home
    node tools/label-review/run.mjs --local --size all

The default laptop run covers every checkpoint. Select the capture index in the gallery or open Label review/captures.html directly. Each name links to its PNG. captures.csv includes the capture ID, screen name, application and ID, tool, choice, viewport, status, filename, page, review question, repeat command and error. review.json preserves the machine-readable records and image hashes. The index starts with pending screens before launching the browser. The latest report is authoritative if older images remain on disk.

Label review/logs contains timestamped runs, latest.log, last-review.log and last-copy.log. A launcher error before Node starts may only have latest.log. Look for FAIL, a scene ID, a stack trace or a missing executable. Blocked external lookups can appear as network warnings in an offline run. A failed scene is identified in failed-screens.json and a failed or incomplete run cannot be exported. After a targeted retry, run the full set again before export. Logs may contain local paths. Keep logs and exported notes private.

## Copy and publication

1. Inspect the fictional examples. Run Copy-to-Website.cmd. It stages a clean website gallery at Label review/website/ui-review/PRODUCT/index.html. Open that index before sharing. Export includes only reviewed PNGs, the generated HTML and an ownership manifest of filenames and hashes. It excludes the private report, prompts, label map, logs, notes, comparison images and unrelated files. It checks the prompt lock, source fingerprint, coverage and each image checksum. Existing unmanaged or edited galleries are protected.
2. To integrate a prepared Pages site, run the following from the app root. Supply the actual staging directory containing the website index. This makes a local copy only. Use a disposable build directory when the site gets rebuilt. Copy again after assembly and before packaging. Do not copy the maintainer gallery into a product's published docs or dist tree.

    Copy-to-Website.cmd --site-root "C:\path to\prepared Pages site"

3. For direct GitHub upload, use a separate existing gallery repository with Pages configured from an existing branch root or docs folder and an index.html. Git, an authenticated GitHub CLI and Git commit identity are required. Replace OWNER/REPO below. The command checks the Pages source, clones it into a temporary directory and stages only ui-review/PRODUCT. It displays the target and waits for PUBLISH before committing and pushing. A push can make screenshots public. It never changes repository visibility or Pages settings. A protected branch may reject the push. Check the deployment afterwards. The command excludes the product and builder repositories.

    Copy-to-Website.cmd --github OWNER/REPO

For a non-default report add --from "Label review/after". A review-only run never copies or publishes. Leave generated content out of product Git history. Keep an optional published selection separate from complete developer evidence. TutorPrompts packages docs, Reflective Writer uses docs and Writing Doctor builds a separate gh-pages tree with a fixed copy list. A manual commit to that last branch can stop the normal publisher. This tooling does not alter any of those release processes.

After a complete run, test the index and export safeguards offline with `python tools/label-review/test-export.py`. The test uses a temporary folder.
