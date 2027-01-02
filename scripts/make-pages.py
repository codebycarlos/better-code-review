#!/usr/bin/env python3
"""Writes the extension's own pages from the Markdown the repository shows, so nobody is sent there to read it."""
import html
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "extension" / "pages"
REPO = re.compile(r"https://github\.com/codebycarlos/better-code-review/(?:blob|tree)/main/")
# a page per Markdown file: these have their own names, every other guide is named after its file
PAGES = {"terms": "TERMS.md", "privacy": "docs/guides/privacy.md", "agents": "docs/guides/work-with-your-agent.md",
         "file-format": "docs/reviewer-contract.md", "adapters": "helper/adapters/README.md",
         "adapter-claude": "helper/adapters/claude/README.md", "adapter-interface": "interface/INTERFACE.md"}
PAGES |= {p.stem: p.relative_to(ROOT).as_posix() for p in sorted((ROOT / "docs" / "guides").glob("*.md"))
          if p.relative_to(ROOT).as_posix() not in PAGES.values()}
NAMES = {(ROOT / source).resolve(): f"{name}.html" for name, source in PAGES.items()}
NAMES[(ROOT / "helper" / "adapters" / "claude").resolve()] = "adapter-claude.html"
NAMES[(ROOT / "helper" / "adapters").resolve()] = "adapters.html"


def target(href, source):
    """Where a link goes from inside the extension, or None for a file it has no page for."""
    if REPO.match(href):
        href, base = REPO.sub("", href), ROOT
    elif re.match(r"(https?|chrome|mailto):", href):
        return href
    else:
        base = (ROOT / source).parent
    path, _, anchor = href.partition("#")
    name = NAMES.get((base / path).resolve()) if path else ""
    if name is None:
        return None
    return name + (f"#{anchor}" if anchor else "")


def asset(href, source):
    """Copies a picture beside the pages and returns its address there."""
    found = ((ROOT / source).parent / href).resolve()
    kept = OUT / "images" / found.relative_to(ROOT / "docs" / "images")
    kept.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(found, kept)
    return kept.relative_to(OUT).as_posix()


def inline(text, source):
    # a "see ..." sentence whose page the extension does not have is left out
    for sentence in re.findall(r"[^.]*\b[Ss]ee \[[^\]]+\]\([^)]+\)[^.]*\.\s*", text):
        if any(target(h, source) is None for h in re.findall(r"\]\(([^)]+)\)", sentence)):
            text = text.replace(sentence, "")
    codes = []

    def keep(m):
        codes.append(f"<code>{html.escape(m[2].strip(), quote=False)}</code>")
        return f"\0{len(codes) - 1}\0"

    text = re.sub(r"(`+)(.+?)(?<!`)\1(?!`)", keep, text.strip())
    text = html.escape(text, quote=False)

    def link(m):
        href = target(m[2], source)
        if href is None:
            return m[1]
        outside = ' target="_blank" rel="noopener"' if href.startswith("https://") else ""
        return f'<a href="{html.escape(href)}"{outside}>{m[1]}</a>'

    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", link, text)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    return re.sub("\0(\\d+)\0", lambda m: codes[int(m[1])], text)


def cells(line):
    return [c.strip().replace("\\|", "|") for c in re.split(r"(?<!\\)\|", line.strip().strip("|"))]


def slug(heading):
    return re.sub(r"[^\w\- ]", "", re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", heading).strip().lower()).replace(" ", "-")


ITEM = re.compile(r"(-|\d+\.) +")
IMAGE = re.compile(r"!\[(.*)\]\((.+)\)")


def starts(line):
    return bool(ITEM.match(line)) or line.startswith(("#", "|", "> ", "```", "<"))


def blocks(lines, source):
    out, i = [], 0

    def take(wanted):
        nonlocal i
        first = i
        while i < len(lines) and wanted(lines[i]):
            i += 1
        return lines[first:i]

    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
        elif line.startswith("```"):
            fence = line[:len(line) - len(line.lstrip("`"))]
            i += 1
            code = take(lambda l: l.rstrip() != fence)
            i += 1
            out.append('<pre tabindex="0"><code>' + html.escape("\n".join(code), quote=False) + "</code></pre>")
        elif line.startswith("#"):
            words = line.lstrip("#")
            level = len(line) - len(words)
            out.append(f'<h{level} id="{slug(words)}">{inline(words, source)}</h{level}>')
            i += 1
        elif line.startswith("<!--"):
            take(lambda l: "-->" not in l)
            i += 1
        elif line.startswith("<"):
            tags = "\n".join(take(str.strip))
            out.append(re.sub(r'\b(src|srcset)="([^"]+)"', lambda m: f'{m[1]}="{asset(m[2], source)}"', tags))
        elif line.startswith("|"):
            head, _, *body = take(lambda l: l.startswith("|"))
            row = lambda l, tag: "<tr>" + "".join(f"<{tag}>{inline(c, source)}</{tag}>" for c in cells(l)) + "</tr>"
            out.append("<table>\n<thead>" + row(head, "th") + "</thead>\n<tbody>\n" + "\n".join(row(l, "td") for l in body) + "\n</tbody>\n</table>")
        elif line.startswith("> "):
            out.append("<blockquote><p>" + inline(" ".join(l[2:] for l in take(lambda l: l.startswith("> "))), source) + "</p></blockquote>")
        elif ITEM.match(line):
            ordered = line[0].isdigit()
            tag, start = ("ol", f' start="{int(line.split(".")[0])}"' if ordered and not line.startswith("1.") else "") if ordered else ("ul", "")
            items = []
            while i < len(lines):
                found = ITEM.match(lines[i])
                if not found or lines[i][0].isdigit() != ordered:
                    break
                width, body = found.end(), [lines[i][found.end():]]
                i += 1
                # indented lines, and blank lines before them, belong to the item
                while i < len(lines) and (lines[i].startswith("  ") or (not lines[i].strip() and lines[i + 1:i + 2] and lines[i + 1].startswith("  "))):
                    body.append(lines[i][min(width, len(lines[i]) - len(lines[i].lstrip())):])
                    i += 1
                inner = blocks(body, source)
                items.append("<li>" + re.sub(r"^<p>(.*?)</p>", r"\1", inner, flags=re.S) + "</li>")
                if i + 1 < len(lines) and not lines[i].strip() and ITEM.match(lines[i + 1]):
                    i += 1
            out.append(f"<{tag}{start}>\n" + "\n".join(items) + f"\n</{tag}>")
        elif IMAGE.fullmatch(line):
            found = IMAGE.fullmatch(line)
            out.append(f'<img src="{asset(found[2], source)}" alt="{html.escape(found[1])}">')
            i += 1
        else:
            para = [line]
            i += 1
            para += take(lambda l: l.strip() and not starts(l))
            words = inline(" ".join(l.strip() for l in para), source)
            if words:
                out.append(f"<p>{words}</p>")
    return "\n".join(out)


def page(name, source):
    lines = (ROOT / source).read_text().split("\n")
    title = html.escape(next(l for l in lines if l.startswith("# "))[2:].strip(), quote=False)
    body = blocks(lines, source)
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
<body class="page-{name}">
  <main>
{body}
  </main>
</body>
</html>
"""


OUT.mkdir(exist_ok=True)
shutil.rmtree(OUT / "images", ignore_errors=True)
for name, source in PAGES.items():
    (OUT / f"{name}.html").write_text(page(name, source))
