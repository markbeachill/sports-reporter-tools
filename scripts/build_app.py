"""Build the Sports Reporter app from the pinned TutorPrompts checkout.

    python scripts/build_app.py ../tutorprompts                 build
    python scripts/build_app.py ../tutorprompts --any-commit    try a commit that isn't pinned

It writes the app prompts (docs/prompt-libraries/app), the web app (docs/draft-desk) and a
desktop folder ready for electron-builder (.build/app/desktop). The editor code, the prompt
generator and the label compiler all come from the checkout. Nothing is written to it.
"""
import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src/prompt-library"
BUILD = ROOT / ".build"
# The generator checks an app prompt's fixed lines by Draft Desk's names. These are ours.
NAMES = {
    "# READ THIS FIRST — SPORTS REPORTER COACHING SESSION": "# READ THIS FIRST — DRAFT DESK TUTOR SESSION",
    "into Sports Reporter": "into Draft Desk",
}
# Family fields the generator needs and this library has no use for.
FAMILY = {"SR1": "Match reports", "SR2": "Match reports", "SR3": "Previews", "SR4": "Features"}


def run(*args, cwd=ROOT):
    # Errors are not captured, so the builder can say which setting no longer matches.
    return subprocess.run(args, cwd=cwd, check=True, text=True, stdout=subprocess.PIPE, encoding="utf-8").stdout.strip()


def load_generator(upstream):
    sys.path.insert(0, str(upstream / "scripts"))
    # This repository has a script of the same name; the checkout's must win.
    sys.path[:] = [p for p in sys.path if Path(p or ".").resolve() != ROOT / "scripts"]
    import build_prompt_libraries as generator

    if Path(generator.__file__).resolve().parents[1] != upstream:
        raise SystemExit("Loaded the wrong generator")
    metadata = json.loads((SRC / "tool-metadata.json").read_text(encoding="utf-8"))
    for tool in metadata["tools"]:
        label = FAMILY[tool["code"]]
        tool.update(
            family=label, family_label=label, mini_family_label=label,
            master_manifest_description=tool["launcher_description"],
            mini_manifest_description=tool["launcher_description"],
            launcher_description=tool["launcher_description"][0].upper() + tool["launcher_description"][1:],
        )
    BUILD.mkdir(exist_ok=True)
    release = BUILD / "release.yml"
    version = generator.read_simple_yaml(SRC / "release.yml")
    release.write_text(
        f"release_version: {version['release_version']}\nprompt_library_version: {version['release_version']}\n"
        f"release_date: {version.get('release_date', '')}\n", encoding="utf-8")
    (BUILD / "tool-metadata.json").write_text(json.dumps(metadata), encoding="utf-8")
    settings = dict(
        ROOT=ROOT, SRC=SRC, RELEASE_YML=release, TOOL_METADATA=BUILD / "tool-metadata.json",
        APP_PACK_DIR=SRC / "app-packs", APP_VARIANT_DIR=SRC / "app-variants",
        FAMILY_ORDER=list(dict.fromkeys(FAMILY.values())),
        APP_SUMMARY_START="=== SPORTS REPORTER SUMMARY ===",
        APP_SUMMARY_END="=== END SPORTS REPORTER SUMMARY ===",
        APP_SHORT_SUMMARY_START="=== SPORTS REPORTER SHORT SUMMARY ===",
        APP_SHORT_SUMMARY_END="=== END SPORTS REPORTER SHORT SUMMARY ===",
    )
    for name, value in settings.items():
        if not hasattr(generator, name):
            raise SystemExit(f"The generator has no {name} any more")
        setattr(generator, name, value)
    check = generator.validate_app_template

    def validate(spec, text, tool):
        if "Draft Desk" in text or "DRAFT DESK" in text:
            raise ValueError("An app prompt still names Draft Desk")
        for ours, theirs in NAMES.items():
            text = text.replace(ours, theirs)
        check(spec, text, tool)

    generator.validate_app_template = validate
    return generator


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("upstream", type=Path)
    parser.add_argument("--any-commit", action="store_true")
    args = parser.parse_args()
    upstream = args.upstream.resolve()
    pinned = json.loads((ROOT / "app/product.json").read_text(encoding="utf-8"))["tutorprompts"]["commit"]
    if not args.any_commit and (run("git", "rev-parse", "HEAD", cwd=upstream) != pinned or run("git", "status", "--porcelain", cwd=upstream)):
        raise SystemExit(f"Expected a clean TutorPrompts checkout at {pinned}")
    if not (upstream / "tools/product-app/node_modules/acorn").is_dir():
        raise SystemExit("First run: npm ci --prefix " + str(upstream / "tools/product-app"))

    generator = load_generator(upstream)
    prompts = generator.build_app_outputs(generator.load_tool_metadata())
    out = ROOT / "docs/prompt-libraries/app"
    shutil.rmtree(out, ignore_errors=True)
    for path, text in prompts:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text.replace("Draft Desk loads this file", "The app loads this file").encode())
    digest = hashlib.sha256(b"".join(p.read_bytes() for p in sorted(out.iterdir()))).hexdigest()

    from product_labels import emit
    emit(ROOT / "src/product.labels.json", BUILD / "catalogue.js")
    print(run("node", str(upstream / "tools/product-app/build.mjs"), str(ROOT / "app/product-app.mjs")))
    desktop = BUILD / "app/desktop"
    print(run("node", "scripts/copy-web.mjs", cwd=desktop))
    print(run("node", "scripts/check-web.mjs", cwd=desktop))
    print(f"{len(prompts)} app prompt files, {digest[:12]}")


if __name__ == "__main__":
    main()
