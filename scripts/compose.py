"""Compose a library or an app template from one or more local catalogues."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from types import SimpleNamespace

from prompt_engine import VERSION, TOOL_MODES, assemble


def digest(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def index(roots):
    catalogues = {}
    tools = {}
    for root in roots:
        src = Path(root) / "src" / "prompt-library"
        cfg = read_json(src / "catalogue.json")
        name = cfg["name"]
        require(name not in catalogues, f"Duplicate catalogue {name}")
        rel = next(p for p in (src / "release.yml", src.parent / "release.yml") if p.exists())
        version = re.search(r"(?m)^release_version: *([0-9.]+)", rel.read_text(encoding="utf-8"))[1]
        catalogues[name] = (src, cfg, version)
        for row in read_json(src / "tool-metadata.json")["tools"]:
            key = name + ":" + row["id"]
            require(key not in tools, f"Duplicate tool {key}")
            tools[key] = SimpleNamespace(**row, key=key, owner=name)
    return catalogues, tools


def select(tools, selectors):
    require(isinstance(selectors, list) and selectors, "Supply an ordered list of tools")
    result = []
    for selector in selectors:
        matches = [t for t in tools.values() if selector in
                   (t.key, t.owner + ":" + t.code, t.code, t.id)]
        require(len(matches) == 1, f"Unknown or ambiguous tool {selector!r}")
        result.append(matches[0])
    for field in ("id", "code", "title"):
        values = [getattr(t, field).casefold() for t in result]
        require(len(set(values)) == len(result), f"Colliding {field} in output")
    return result


def build(recipe, roots):
    allowed = {"schema_version", "id", "profile", "kind", "include_tools", "delivery"}
    require(not set(recipe) - allowed and recipe.get("schema_version") == 1, "Invalid recipe schema")
    name = recipe["id"]
    require(re.fullmatch("[a-z0-9-]+", name), "Invalid recipe id")
    catalogues, registry = index(roots)
    profile = recipe["profile"]
    src, cfg, version = catalogues[profile]
    chosen = select(registry, recipe["include_tools"])
    kind = recipe["kind"]
    require(kind in ("app", "custom") and kind in cfg["layouts"], "Unsupported layout")
    app = kind == "app"
    layout = cfg["layouts"][kind]
    delivery = recipe.get("delivery", "chat")
    require(delivery in ("direct", "chat") and (app or "delivery" not in recipe), "Invalid delivery")
    require(not app or len(chosen) == 1, "App requires one tool")
    require(layout["sections"].count("shared/01-global-rules.md") == 1, "Missing or repeated global rules")
    blocks = {}
    trace = []
    releases = {profile: version}

    def load(owner, rel):
        base = catalogues[owner][0].resolve()
        path = (base / rel).resolve()
        require(path.is_relative_to(base) and path.suffix == ".md", f"Invalid path {rel}")
        raw = path.read_bytes()
        trace.append({"source": owner + ":" + rel, "sha256": digest(raw)})
        return raw.decode("utf-8").replace("\r\n", "\n")

    require(len(layout["sections"]) == len(set(layout["sections"])), "Duplicate section")
    require("shared/05-help-system.md" in layout["sections"] or app, "Library help is required")
    paths = []
    for t in chosen:
        releases[t.owner] = catalogues[t.owner][2]
        rel = "tools/" + t.id + ".md"
        text = load(t.owner, rel)
        front = text.split("---\n", 2)[1]
        fields = dict(re.findall(r"(?m)^(\w+): (.+)$", front))
        for k, v in (("tool_code", t.code), ("id", t.id), ("run_policy", "selected_only")):
            require(fields.get(k) == v, f"{t.key}: inconsistent {k}")
        require(t.tool_mode in TOOL_MODES and fields.get("tool_mode") == t.tool_mode,
                f"{t.key}: inconsistent mode")
        require(t.key in layout["approved"], f"{t.key}: outside reviewed {profile} {kind} tools")
        if t.owner != profile:
            policy = cfg["imports"][t.key]
            require(digest(text.encode()) == policy["sha256"], f"Review changed import {t.key}")
            for old, new in policy["replace"]:
                require(text.count(old) == 1, f"Stale adaptation for {t.key}")
                text = text.replace(old, new)
        paths.append(rel)
        blocks[rel] = text

    def read(rel):
        if rel in blocks:
            trace.append({"selected": rel, "adapted_sha256": digest(blocks[rel].encode())})
            return blocks[rel]
        return load(profile, rel)

    def render(text, spec, tools):
        menu = "\n".join(f"{i}. **{t.code} — {t.title}** — {t.launcher_description}"
                         for i, t in enumerate(tools, 1))
        routes = "\n".join(f"{i} | {t.code} | {t.title} | {t.id}" for i, t in enumerate(tools, 1))
        for key, value in {"MENU": menu, "ROUTES": routes, "TOOL_CODE": tools[0].code,
                           "TITLE": name.replace("-", " ").title(), "MODE": tools[0].tool_mode}.items():
            text = text.replace("{{" + key + "}}", value)
        return text

    def renumber(text, number):
        text = re.sub(r"(?m)^master_number: .*\n", "", text)
        if app:
            return re.sub(r"(?m)^menu_number: .*\n", "", text)
        return re.sub(r"(?m)^menu_number: .*$", f"menu_number: {number}", text)

    spec = dict(id=name, kind=kind, app_delivery=delivery, tools=paths, tool_metadata_mode="mini",
                sections=layout["sections"], header=layout["header"], footer=layout.get("footer", []))
    output = assemble(spec, chosen, read, render, renumber)
    require(output.count("\nid: global-rules\n") == 1, "Expected one global rules block")
    for i, t in enumerate(chosen, 1):
        require(output.count(f"\nid: {t.id}\n") == 1, f"Invalid block {t.key}")
        if not app:
            require(f"{i} | {t.code} | {t.title} | {t.id}" in output and
                    f"{i}. **{t.code} — {t.title}**" in output, "Routing mismatch")
    require(not re.search(r"\{\{[^{}\n]+\}\}", output), "Unresolved placeholder")
    if app:
        require(re.findall(r"\[\[(\w+)\]\]", output) == ["EXCERPT"], "Invalid app fields")
        require("return to the menu" not in output and "id: launcher" not in output, "Navigation leak")
    manifest = dict(builder=VERSION, recipe=recipe, releases=releases, blocks=trace,
                    selected=[t.key for t in chosen], sha256=digest(output.encode()),
                    fields=["EXCERPT"] if app else [])
    return output, manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recipe", type=Path)
    parser.add_argument("--root", action="append", type=Path, help="repeat for each catalogue")
    parser.add_argument("--out", type=Path, help="omit to preview without writing")
    args = parser.parse_args()
    output, manifest = build(read_json(args.recipe), args.root or [Path.cwd()])
    data = json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"
    if not args.out:
        print(data)
        return
    args.out.mkdir(exist_ok=True, parents=True)
    name = manifest["recipe"]["id"]
    targets = ((".md", output), (".json", data))
    for ext, _ in targets:
        require(not (args.out / (name + ext)).exists(), f"Output already exists: {name + ext}")
    for ext, content in targets:
        path = args.out / (name + ext)
        with path.open("xb") as f:
            f.write(content.encode())
        print(path)


if __name__ == "__main__":
    main()
