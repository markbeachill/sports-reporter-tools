"""Build the menu library and the single-tool downloads from src/prompt-library.

    python scripts/build_prompt_libraries.py          write the downloads
    python scripts/build_prompt_libraries.py --check  fail if a committed download is stale

The menu library is assembled by the shared compose.py (see scripts/prompt-platform.sha256).
Each SR tool is self-contained, so a single-tool download is its source file without the
LIBRARY ONLY labels, which mark the steps the Sports Reporter app does for the writer.
"""
import argparse
import hashlib
import io
import json
import sys
import zipfile
from pathlib import Path

from compose import build, digest, read_json
from prompt_engine import resolve_library_only

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src/prompt-library"
OUT = ROOT / "docs/prompt-libraries"
LIBRARY = "sports_reporter_library.md"


def zip_bytes(files):
    """A ZIP whose bytes depend only on its contents."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_STORED) as z:
        for name, text in files.items():
            info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o644 << 16
            z.writestr(info, text.encode())
    return buffer.getvalue()


def outputs():
    recipe = read_json(SRC / "recipes/sports-reporter.json")
    library, manifest = build(recipe, [ROOT])
    version = manifest["releases"]["sports-reporter"]
    files = {LIBRARY: library}
    tools = []
    for row in read_json(SRC / "tool-metadata.json")["tools"]:
        text = (SRC / "tools" / (row["id"] + ".md")).read_text(encoding="utf-8")
        text = resolve_library_only(text, True, row["id"])
        name = f"single-tools/{row['code'].lower()}_{row['id'].replace('-', '_').removesuffix('_sr3')}.md"
        files[name] = text
        tools.append({"code": row["code"], "title": row["title"], "file": name, "sha256": digest(text.encode())})
    manifest["downloads"] = tools
    result = {}
    for folder in ("latest", "v" + version):
        for name, text in files.items():
            result[OUT / folder / name] = text.encode()
        result[OUT / folder / "sports_reporter_prompts.zip"] = zip_bytes(files)
        result[OUT / folder / "manifest.json"] = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode()
    return result


def check_pin():
    for line in (ROOT / "scripts/prompt-platform.sha256").read_text(encoding="utf-8").splitlines():
        expected, name = line.split()
        data = (ROOT / "scripts" / name).read_bytes().replace(b"\r\n", b"\n")
        if hashlib.sha256(data).hexdigest() != expected:
            raise SystemExit(f"scripts/{name} differs from the pinned prompt-platform copy")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    check_pin()
    stale = []
    for path, data in outputs().items():
        if path.exists() and path.read_bytes() == data:
            continue
        stale.append(path.relative_to(ROOT).as_posix())
        if not args.check:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    if args.check and stale:
        sys.exit("Stale downloads, run scripts/build_prompt_libraries.py:\n" + "\n".join(stale))
    print("Up to date" if not stale else "Wrote " + str(len(stale)) + " files")


if __name__ == "__main__":
    main()
