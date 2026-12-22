"""Check the layout: tool wording matches the archived originals, and the library holds every tool whole."""
from pathlib import Path

from build_prompt_libraries import LIBRARY, OUT, ROOT, outputs

ARCHIVE = ROOT / "archive/2026-06/source"
TOOLS = ROOT / "src/prompt-library/tools"
ORIGINALS = {
    "match-report-analyser": "SR1-match-report-analyser-v0.6.md",
    "match-report-coach": "SR2-match-report-coach-beginner-route-v0.2.md",
    "match-preview-analyser-sr3": "SR3-match-preview-analyser-v0.5-beta.md",
    "feature-analysis-tool": "SR4-feature-analysis-tool-v0.1.md",
}
# The one change made on joining the shared layout: SR2 had no tool_mode setting.
# When a tool is deliberately revised, remove it from ORIGINALS in the same change.
ADDED = {"match-report-coach": "tool_mode: full_review\n"}


def read(path):
    return path.read_text(encoding="utf-8")


library = outputs()[OUT / "latest" / LIBRARY].decode()
for tool, original in ORIGINALS.items():
    text = read(TOOLS / (tool + ".md"))
    assert text.replace(ADDED.get(tool, "\0"), "", 1) == read(ARCHIVE / original), f"{tool} wording changed"
    assert text.rstrip() in library, f"{tool} is not whole in the library"
for needed in ("I'm stuck", "`prompt`", "`not sure`", "`list tools`"):
    assert needed in library, needed
print("Tool wording matches the originals, and the library holds all four tools whole")
