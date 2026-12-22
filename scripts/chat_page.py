"""Turn a saved chat in testing/records into HTML chat bubbles."""
import html
import re


def inline(text):
    codes = []

    def keep(match):
        codes.append(f"<code>{html.escape(match[1], quote=False)}</code>")
        return f"\0{len(codes) - 1}\0"
    text = html.escape(re.sub(r"`([^`]+)`", keep, text), quote=False)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<!\*)\*(?!\s)([^*]+?)\*(?!\*)", r"<em>\1</em>", text)
    return re.sub(r"\0(\d+)\0", lambda m: codes[int(m[1])], text)


ITEM = re.compile(r"(\s*)([-*+]|\d+[.)])\s+(.*)")
RULE = re.compile(r"\s*([-*_])(\s*\1){2,}\s*$")
TABLE = re.compile(r"\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$")


def cells(line):
    return [inline(c.strip()) for c in line.strip().strip("|").split("|")]


def markdown(text):
    """The Markdown an AI chat uses: headings, lists, quotes, tables, code and paragraphs."""
    lines, out, i = text.split("\n"), [], 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
        elif line.lstrip().startswith("```"):
            end = next((j for j in range(i + 1, len(lines)) if lines[j].lstrip().startswith("```")), len(lines))
            out.append(f"<pre>{html.escape(chr(10).join(lines[i + 1:end]), quote=False)}</pre>")
            i = end + 1
        elif match := re.match(r"(#{1,6})\s+(.*)", line):
            level = min(6, len(match[1]) + 2)  # the page itself has h1 and h2
            out.append(f"<h{level}>{inline(match[2])}</h{level}>")
            i += 1
        elif RULE.match(line):
            out.append("<hr>")
            i += 1
        elif "|" in line and i + 1 < len(lines) and TABLE.match(lines[i + 1]):
            head, rows, i = cells(line), [], i + 2
            while i < len(lines) and "|" in lines[i]:
                rows.append(cells(lines[i]))
                i += 1
            out.append('<div class="scroll"><table><thead><tr>' + "".join(f"<th>{c}</th>" for c in head) + "</tr></thead><tbody>"
                       + "".join("<tr>" + "".join(f"<td>{c}</td>" for c in row) + "</tr>" for row in rows) + "</tbody></table></div>")
        elif line.lstrip().startswith(">"):
            quote = []
            while i < len(lines) and lines[i].lstrip().startswith(">"):
                quote.append(re.sub(r"^\s*>\s?", "", lines[i]))
                i += 1
            out.append(f"<blockquote>{markdown(chr(10).join(quote))}</blockquote>")
        elif match := ITEM.match(line):
            indent, ordered = len(match[1]), match[2][0].isdigit()
            start, items = match[2][:-1], []
            while i < len(lines):
                match = ITEM.match(lines[i])
                if match and len(match[1]) <= indent and match[2][0].isdigit() == ordered:
                    items.append([match[3]])
                elif lines[i].startswith(" " * (indent + 2)) and lines[i].strip():
                    items[-1].append(lines[i][indent + 2:])
                elif not lines[i].strip() and i + 1 < len(lines) and (
                        lines[i + 1].startswith(" " * (indent + 2))
                        or (m := ITEM.match(lines[i + 1])) and len(m[1]) <= indent and m[2][0].isdigit() == ordered):
                    items[-1].append("")
                else:
                    break
                i += 1
            body = ""
            for item in items:
                rest = "\n".join(item[1:]).strip("\n")
                body += f"<li>{inline(item[0])}{markdown(re.sub(r'(?m)^ ', '', rest)) if rest else ''}</li>"
            out.append(f'<ol{"" if start == "1" else f" start={chr(34)}{start}{chr(34)}"}>{body}</ol>' if ordered else f"<ul>{body}</ul>")
        else:
            para = [line]
            i += 1
            while i < len(lines) and lines[i].strip() and not re.match(r"\s*(#{1,6}\s|>|```)", lines[i]) and not ITEM.match(lines[i]):
                para.append(lines[i])
                i += 1
            out.append(f"<p>{'<br>'.join(inline(p.strip()) for p in para)}</p>")
    return "\n".join(out)


def chat(record, user, tutor):
    """The chat from a record, from the chosen tool's first words. The menu before it is left out."""
    turns = re.findall(r"^### Turn \d+ — (Student|Toolkit)\n````\n(.*?)\n````$", record, re.S | re.M)
    if len(turns) < 5 or turns[0][1] != "prompt":
        raise ValueError("not a complete chat record")
    out = ""
    for role, text in turns[3:]:
        kind, name = ("user", user) if role == "Student" else ("tutor", tutor)
        out += f'<section class="turn {kind}"><h2>{name}</h2><div class="bubble">\n{markdown(text)}\n</div></section>\n'
    return f'<div class="chat wide">\n{out}</div>'
