"""Compile product terminology without interpreting prompts or user text."""
import json
import re
from pathlib import Path

VERSION = 1
COMMON = {"open-app": "Open $app-name", "continue-app": "Continue in $app-name",
          "about-app": "About $app-name", "help-app": "How to use $app-name",
          "save": "Save", "cancel": "Cancel", "settings": "Settings"}
REQUIRED = {"app-name","library-name","ai-role","user-role","document-name","review","feedback"}
TOKEN = re.compile(r"\$([a-z][a-z0-9.-]*)")
IDENT = re.compile(r"[a-z0-9][a-z0-9-]*")

def unique(items):
    pairs = dict(items)
    if len(pairs) != len(items):
        raise ValueError("Duplicate label or identifier")
    return pairs

def read(path):
    return json.loads(Path(path).read_text(encoding="utf8"), object_pairs_hook=unique)

def compile_labels(spec, app_id, library_id=None, locale=None):
    if spec["schema"] != VERSION or not IDENT.fullmatch(spec["product"]):
        raise ValueError("Invalid label schema or product")
    app = spec["apps"][app_id]
    library_id = library_id or app["default"]
    if library_id not in app["libraries"] or app["default"] not in app["libraries"]:
        raise ValueError("Unregistered library for " + app_id)
    library = spec["libraries"][library_id]
    locale = locale or spec["defaultLocale"]
    merged = dict(COMMON)
    for layer in (library, spec, app):
        for lang in dict.fromkeys([spec["defaultLocale"], locale]):
            merged.update(layer.get("labels", {}).get(lang, {}))
    resolved = {}
    def resolve(key, trail=()):
        if key in trail or key not in merged:
            raise ValueError("Invalid label reference " + " -> ".join((*trail,key)))
        if key not in resolved:
            value = merged[key]
            if not isinstance(value,str) or not value.strip():
                raise ValueError("Empty label " + key)
            resolved[key] = TOKEN.sub(lambda m:resolve(m[1], (*trail,key)), value)
        return resolved[key]
    for key in sorted(REQUIRED | set(merged)):
        resolve(key)
    tools = {}
    for choice, record in library.get("tools",{}).items():
        if not IDENT.fullmatch(choice) or not re.fullmatch(r"[A-Z]+[0-9]+(?:-[A-Z]+)?",record["code"]):
            raise ValueError("Invalid tool " + choice)
        tool = dict(record)
        for field in ("title","description","action","focus","category"):
            key = "tool."+choice+"."+field
            if key in merged or field=="title":
                tool[field] = resolve(key)
        if tool.get("requires") and tool["requires"] not in library["tools"]:
            raise ValueError("Missing prerequisite for "+choice)
        tools[choice] = tool
    if len({t["title"] for t in tools.values()}) != len(tools):
        raise ValueError("Ambiguous tool names")
    return dict(appId=app_id,libraryId=library_id,productId=spec["product"],
                locale=locale,labels=resolved,tools=tools)

def build(path, locale=None):
    spec = read(path)
    out = {}
    for aid, app in spec["apps"].items():
        if not IDENT.fullmatch(aid):
            raise ValueError(aid)
        for lid in app["libraries"]:
            if not IDENT.fullmatch(lid):
                raise ValueError(lid)
            compile_labels(spec,aid,lid,locale)
        out[aid] = compile_labels(spec,aid,locale=locale)
    if not out:
        raise ValueError("No applications")
    return out

def emit(path, output, locale=None):
    data = build(path,locale)
    Path(output).write_bytes(("window.PRODUCT_CATALOGUE = "+
        json.dumps(data,ensure_ascii=False,indent=2)+";\n").encode())
    return data

if __name__ == "__main__":
    import argparse
    cli=argparse.ArgumentParser()
    cli.add_argument("source")
    cli.add_argument("output")
    cli.add_argument("--locale")
    args=cli.parse_args()
    emit(args.source,args.output,args.locale)
