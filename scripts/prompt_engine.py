"""Pure Markdown assembly. Adapters supply sources, metadata and template expansion."""
from __future__ import annotations

import re
from typing import List

VERSION = "1.0.0"
OPTION_MARKER_RE = re.compile(r"<!-- (?:OPTION: [^>]*|END OPTION) -->")
APP_DELIVERIES = ("chat", "direct")
DELIVERY_BLOCK_RE = re.compile(r"^<!-- DELIVERY: ([a-z]+) -->\n(.*?)^<!-- END DELIVERY -->\n", re.MULTILINE | re.DOTALL)
DELIVERY_MARKER_RE = re.compile(r"<!-- (?:DELIVERY: [^>]*|END DELIVERY) -->")
# Library-only text: whole-line labels in any source (shared/, tools/, pack sections) around
# text that only makes sense in a prompt library with a menu, such as `prompt`, `create md`,
# the launcher or uploads:
#   <!-- LIBRARY ONLY -->
#   ...text...
#   <!-- END LIBRARY ONLY -->
# Library builds remove only the two label lines, so every library is byte-identical to the
# unlabelled source. Draft Desk app builds remove the labels and the text between them.
LIBRARY_ONLY_BLOCK_RE = re.compile(r"^<!-- LIBRARY ONLY -->\n(.*?)^<!-- END LIBRARY ONLY -->\n", re.MULTILINE | re.DOTALL)
LIBRARY_ONLY_MARKER_RE = re.compile(r"<!-- (?:END )?LIBRARY ONLY -->")
# Tool-mode blocks: the global rules describe all four tool modes, which a library needs
# because it holds many tools. A Draft Desk app prompt holds one tool, so it keeps only the
# block for that tool's mode. Whole-line labels, with the names used for tool_mode:
#   <!-- TOOL MODE: interactive -->
#   ...text for interactive tools...
#   <!-- END TOOL MODE -->
# Library builds remove only the label lines (libraries stay byte-identical).
TOOL_MODES = ("routing_helper", "interactive", "full_review", "tiered_review")
TOOL_MODE_BLOCK_RE = re.compile(r"^<!-- TOOL MODE: ([a-z_]+) -->\n(.*?)^<!-- END TOOL MODE -->\n", re.MULTILINE | re.DOTALL)
TOOL_MODE_MARKER_RE = re.compile(r"<!-- (?:TOOL MODE: [^>]*|END TOOL MODE) -->")

def resolve_tool_modes(text: str, mode: str | None, where: str) -> str:
    """Keep every tool-mode block (mode None, for libraries) or only the block for one mode
    (Draft Desk app prompts). The label lines are always removed."""
    found: List[str] = []
    def one(match: "re.Match[str]") -> str:
        name, body = match.group(1), match.group(2)
        if name not in TOOL_MODES:
            raise ValueError(f"{where}: unknown TOOL MODE {name!r}; use one of {', '.join(TOOL_MODES)}")
        if TOOL_MODE_MARKER_RE.search(body):
            raise ValueError(f"{where}: TOOL MODE blocks are nested or a closing label is missing")
        found.append(name)
        return body if mode is None or name == mode else ""
    out = TOOL_MODE_BLOCK_RE.sub(one, text)
    if TOOL_MODE_MARKER_RE.search(out):
        raise ValueError(f"{where}: unmatched or malformed TOOL MODE label (labels must be whole lines)")
    if mode is not None and found and mode not in found:
        raise ValueError(f"{where}: no TOOL MODE block for this tool's mode {mode!r}")
    return out


def resolve_library_only(text: str, keep: bool, where: str) -> str:
    """Keep (libraries) or drop (Draft Desk app prompts) the text inside LIBRARY ONLY labels.
    The label lines themselves are always removed."""
    def one(match: "re.Match[str]") -> str:
        body = match.group(1)
        if LIBRARY_ONLY_MARKER_RE.search(body):
            raise ValueError(f"{where}: LIBRARY ONLY labels are nested or a closing label is missing")
        return body if keep else ""
    out = LIBRARY_ONLY_BLOCK_RE.sub(one, text)
    if LIBRARY_ONLY_MARKER_RE.search(out):
        raise ValueError(f"{where}: unmatched or malformed LIBRARY ONLY label (labels must be whole lines)")
    return out


def resolve_deliveries(text: str, delivery: str | None, where: str) -> str:
    """Keep the blocks for one delivery and drop the others. delivery None drops all blocks."""
    def keep(match: "re.Match[str]") -> str:
        name, body = match.group(1), match.group(2)
        if name not in APP_DELIVERIES:
            raise ValueError(f"{where}: unknown delivery {name!r}; use one of {', '.join(APP_DELIVERIES)}")
        if DELIVERY_MARKER_RE.search(body):
            raise ValueError(f"{where}: delivery blocks cannot be nested")
        return body if name == delivery else ""
    out = DELIVERY_BLOCK_RE.sub(keep, text)
    if DELIVERY_MARKER_RE.search(out):
        raise ValueError(f"{where}: unmatched or malformed delivery marker (markers must be whole lines)")
    return out


def assemble(spec, tool_meta, read_source, render_generated_sections, mini_tool_metadata):
    """Assemble a resolved recipe without reading release paths or writing files."""
    if str(spec.get("kind", "")).lower() == "app" and len(tool_meta) != 1:
        raise ValueError("An app template requires exactly one base tool")
    sections = spec["sections"]
    tools = spec["tools"]
    footer = spec.get("footer", [])
    mode = str(spec.get("tool_metadata_mode", "master"))
    if not isinstance(sections, list) or not isinstance(tools, list) or not isinstance(footer, list):
        raise ValueError(f"{spec['id']}: sections, tools and footer must be lists")

    if spec.get("header"):
        # App packs replace the library activation header with their own.
        header_text = render_generated_sections(read_source(str(spec["header"])), spec, tool_meta)
    else:
        header_text = read_source("header.md")
    parts: List[str] = [header_text]
    for rel in sections:
        section = read_source(str(rel))
        section = render_generated_sections(section, spec, tool_meta)
        parts.append(section)

    menu_i = 0
    for rel in tools:
        block = read_source(str(rel))
        if str(rel).startswith("tools/"):
            menu_i += 1
            if mode == "mini":
                block = mini_tool_metadata(block, menu_i)
        elif str(rel).startswith("app-variants/"):
            # App variant blocks follow their base tool block and may use app placeholders.
            block = render_generated_sections(block, spec, tool_meta)
        parts.append(block)
    footer_parts = [render_generated_sections(read_source(str(rel)), spec, tool_meta) for rel in footer]

    output_text = "\n\n\n".join(part.rstrip("\n") for part in parts).rstrip()
    if footer_parts:
        joiner = "\n\n\n" if str(spec.get("kind", "")).lower() == "app" else ""
        output_text += "".join(joiner + part.rstrip("\n") for part in footer_parts)
    output_text += "\n"
    is_app = str(spec.get("kind", "")).lower() == "app"
    output_text = resolve_library_only(output_text, keep=not is_app, where=str(spec.get("id")))
    # An app prompt holds one tool (the first tool block; a variant follows its base tool).
    app_mode = tool_meta[0].tool_mode if is_app else None
    output_text = resolve_tool_modes(output_text, app_mode, str(spec.get("id")))
    if is_app:
        # One app source, one prompt per delivery (see APP_DELIVERIES).
        delivery = str(spec.get("app_delivery", "chat"))
        output_text = resolve_deliveries(output_text, delivery, str(spec.get("id")))
    elif DELIVERY_MARKER_RE.search(output_text):
        # Delivery blocks belong to Draft Desk sources only. A library must never carry one.
        raise ValueError(f"{spec.get('id')}: delivery markers are only allowed in pack-sections/app/ and app-variants/")
    if not is_app and OPTION_MARKER_RE.search(output_text):
        # Request options belong to Draft Desk sources only, like delivery blocks.
        raise ValueError(f"{spec.get('id')}: option markers are only allowed in pack-sections/app/ and app-variants/")
    if re.search(r"\{\{[A-Z_]+\}\}", output_text):
        raise ValueError(f"{spec['id']}: unresolved build placeholder")
    return output_text
