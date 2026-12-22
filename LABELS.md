# Names and labels

`src/product.labels.json` holds the names the app shows: the app, its tools and their descriptions. Keep the IDs, order and tool codes, because saved drafts use them. Rebuild with `python scripts/build_app.py ../tutorprompts`. The website's own copies of tool names are in `scripts/build_site.py`.

`scripts/product_labels.py` is a pinned copy from prompt-platform, used by the screen review. `python scripts/check_labels.py` checks it.

## See the screens

`Review-UI.cmd` takes pictures of the website and app with made-up pieces. `Copy-to-Website.cmd` prepares the gallery shown on [UI Review](https://markbeachill.github.io/ui-review/). It asks at the end, and nothing is published unless you type PUBLISH. To see the published screens without running anything, read [screens.txt](https://markbeachill.github.io/ui-review/ui-review/sports-reporter/screens.txt). See [the review guide](tools/label-review/README.md).

`tools/label-review` is a pinned copy from desktop-platform, apart from `product.json` and `review.lock.json`. The lock also records the app's prompts. After an approved prompt change, update their checksums there, or the review will stop.
