#!/usr/bin/env python3
"""Writes the extension's own terms, privacy and agent pages from their Markdown, so nobody is sent to the repository to read them."""
import html
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "extension" / "pages"
PAGES = {"terms": "TERMS.md", "privacy": "docs/guides/privacy.md", "agents": "docs/guides/work-with-your-agent.md"}
LOCAL = {
    "TERMS.md": "terms.html",
    "privacy.md": "privacy.html",
    "work-with-your-agent.md": "agents.html",
    "getting-started.md#install-the-helper": "../options/options.html#helper",
}


def target(href):
    if href.startswith("https://"):
        return href
    return next((page for end, page in LOCAL.items() if href.endswith(end)), None)


def inline(text):
    # a "see ..." sentence whose page the extension does not have is left out
    for sentence in re.findall(r"[^.]*\b[Ss]ee \[[^\]]+\]\([^)]+\)[^.]*\.\s*", text):
        if any(target(h) is None for h in re.findall(r"\]\(([^)]+)\)", sentence)):
            text = text.replace(sentence, "")
    text = html.escape(text.strip(), quote=False)

    def link(m):
        href = target(m[2])
        if href is None:
            return m[1]
        outside = ' target="_blank" rel="noopener"' if href.startswith("https://") else ""
        return f'<a href="{href}"{outside}>{m[1]}</a>'

    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", link, text)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    return re.sub(r"`([^`]+)`", r"<code>\1</code>", text)


def cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def block(text):
    lines = text.split("\n")
    first = lines[0]
    if first.startswith("#"):
        level = len(first) - len(first.lstrip("#"))
        return f"<h{level}>{inline(first[level:])}</h{level}>"
    if first.startswith("|"):
        row = lambda line, tag: "<tr>" + "".join(f"<{tag}>{inline(c)}</{tag}>" for c in cells(line)) + "</tr>"
        return "<table>\n<thead>" + row(first, "th") + "</thead>\n<tbody>\n" + "\n".join(row(l, "td") for l in lines[2:]) + "\n</tbody>\n</table>"
    if first.startswith("- "):
        return "<ul>\n" + "\n".join(f"<li>{inline(l[2:])}</li>" for l in lines) + "\n</ul>"
    if first.startswith("> "):
        return "<blockquote><p>" + inline(" ".join(l[2:] for l in lines)) + "</p></blockquote>"
    image = re.fullmatch(r"!\[(.*)\]\((.+)\)", first)
    if image:
        source = (ROOT / "docs" / "guides" / image[2]).resolve()
        shutil.copyfile(source, OUT / source.name)
        return f'<img src="{source.name}" alt="{html.escape(image[1])}">'
    words = inline(" ".join(lines))
    return f"<p>{words}</p>" if words else ""


def page(source):
    blocks = [b for b in (ROOT / source).read_text().split("\n\n") if b.strip()]
    title = blocks[0].lstrip("# ").strip()
    body = "\n".join(block(b.strip()) for b in blocks)
    return f"""<!doctype html>
<!-- Written by scripts/make-pages.py from {source}: edit that file. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Better Code Review: {title}</title>
<link rel="stylesheet" href="../ui/base.css">
<link rel="stylesheet" href="pages.css">
</head>
<body>
  <main>
{body}
  </main>
</body>
</html>
"""


OUT.mkdir(exist_ok=True)
for name, source in PAGES.items():
    (OUT / f"{name}.html").write_text(page(source))
