"""Reads a pull request with gh, and understands its diff."""
import json
import re

from common import PR_URL, Failure, gh

DIFF_LIMIT = 150_000
# the walkthrough reads more than the comment jobs do
WALK_LIMIT, WALK_FILE, WALK_LINES = 270_000, 45_000, 3000
LINE_CHARS, ART_LINE_CHARS, ART_LINES = 300, 5000, 200
ART_NOTE = "[artwork or very long lines: not shown]"
CUT_NOTE = "[the rest of this file is left out]"
HUNK = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")


def target(url):
    hit = PR_URL.match(url if isinstance(url, str) else "")
    if not hit:
        raise Failure("That is not the address of a pull request.")
    owner, repo, number = hit.groups()
    return "%s/%s" % (owner, repo), int(number)


def view(url):
    slug, number = target(url)
    return json.loads(gh(["pr", "view", str(number), "--repo", slug, "--json", "headRefOid,baseRefOid,title,body,state,id"], timeout=20))


def diff(url):
    slug, number = target(url)
    return gh(["pr", "diff", str(number), "--repo", slug])


def since_diff(slug, number, since, head):
    """The diff of the commits after `since`, or None when that commit is no longer behind the head."""
    if not re.fullmatch(r"[0-9a-f]{7,40}", since):
        return None
    path = "repos/%s/compare/%s...%s" % (slug, since, head)
    try:
        if gh(["api", path, "--jq", ".status"]).strip() not in ("ahead", "identical"):
            return None
        return gh(["api", path, "-H", "Accept: application/vnd.github.diff"])
    except Failure:
        return None


def parse(text):
    """One entry per file: path, status, hunks (as GitHub wrote them) and lines as (side, number, mark, text)."""
    files, one, old, new, left, right = [], None, 0, 0, 0, 0
    for line in text.split("\n"):
        if left > 0 or right > 0 or (one and one["hunks"] and line.startswith("\\")):
            mark = line[:1] or " "
            one["hunks"].append(line)
            if mark == "+":
                one["lines"].append(("RIGHT", new, "+", line[1:]))
                new, right = new + 1, right - 1
            elif mark == "-":
                one["lines"].append(("LEFT", old, "-", line[1:]))
                old, left = old + 1, left - 1
            elif mark == " ":
                one["lines"].append(("RIGHT", new, " ", line[1:]))
                old, new, left, right = old + 1, new + 1, left - 1, right - 1
        elif line.startswith("diff --git "):
            path = line.rsplit(" b/", 1)[-1].strip('"')
            one = {"path": path, "status": "changed", "hunks": [], "lines": []}
            files.append(one)
        elif one is None:
            continue
        elif HUNK.match(line):
            hit = HUNK.match(line)
            old, new = int(hit.group(1)), int(hit.group(3))
            left = int(hit.group(2) if hit.group(2) is not None else 1)
            right = int(hit.group(4) if hit.group(4) is not None else 1)
            one["hunks"].append(line)
        elif line.startswith("new file"):
            one["status"] = "added"
        elif line.startswith("deleted file"):
            one["status"] = "removed"
        elif line.startswith("rename to "):
            one["status"], one["path"] = "renamed", line[10:]
    return files


def within(files, limit=DIFF_LIMIT):
    """Whole files up to the limit, and the files left out."""
    used, kept, dropped = 0, [], []
    for one in files:
        size = sum(len(h) + 1 for h in one["hunks"])
        if used + size > limit:
            dropped.append(one["path"])
        else:
            used += size
            kept.append(one)
    return kept, dropped


def for_walkthrough(files):
    """(files as the AI reads them, paths left out whole, {path: why} for every file not read in full)."""
    room, kept, out, why = WALK_LIMIT, [], [], {}
    for one in files:
        hunks = one["hunks"]
        lines = [line for h in hunks for line in h.split("\n")]
        if any(line[:1] == "+" and len(line) > ART_LINE_CHARS for line in lines) or (
                one["path"].lower().endswith(".svg") and len(lines) > ART_LINES):
            kept.append(dict(one, hunks=[ART_NOTE], lines=[]))
            why[one["path"]] = "Artwork or very long lines."
            continue
        take, used, limit = [], 0, min(room, WALK_FILE)
        for line in lines[:WALK_LINES]:
            line = line[:LINE_CHARS + 1]
            if used + len(line) + 1 > limit:
                break
            take.append(line)
            used += len(line) + 1
        if len(take) < len(lines):
            why[one["path"]] = "The change is too large to read."
            if not any(line[:1] in ("+", "-", " ") for line in take):
                out.append(one["path"])
                continue
        rows = sum(1 for line in take if line[:1] in ("+", "-", " ", ""))
        one = dict(one, lines=one["lines"][:rows], hunks=take + ([CUT_NOTE] if len(take) < len(lines) else []))
        room -= used
        kept.append(one)
    return kept, out, why


def titles(url, limit=100):
    """The newest commits of the pull request, oldest first, without their diffs."""
    slug, number = target(url)
    listed = gh(["api", "--paginate", "repos/%s/pulls/%d/commits" % (slug, number), "--jq",
                 '.[] | {sha: .sha, title: (.commit.message | split("\\n")[0])}'])
    return [json.loads(line) for line in listed.splitlines() if line.strip()][-limit:]


def as_text(files):
    return "\n".join("### %s (%s)\n%s" % (f["path"], f["status"], "\n".join(f["hunks"])) for f in files)


def commits(url, limit=20):
    """(the newest commits, oldest first, each with its parsed diff; how many older ones are left out)."""
    slug, _ = target(url)
    every = titles(url, 250)    # GitHub lists no more than 250
    found = every[-limit:]
    for one in found:
        one["files"] = parse(gh(["api", "repos/%s/commits/%s" % (slug, one["sha"]),
                                 "-H", "Accept: application/vnd.github.diff"]))
    return found, len(every) - len(found)


def locate(files, path, quote):
    """Where the quoted changed lines stand together in this file's diff, as (first line, last line), or None."""
    wanted = quote.rstrip("\n").split("\n")
    if not all(w[:1] in "+-" for w in wanted):
        return None
    for one in files:
        if one["path"] != path:
            continue
        have = [mark + text for _, _, mark, text in one["lines"]]
        for start in range(len(have) - len(wanted) + 1):
            if have[start:start + len(wanted)] == wanted:
                new = [n for side, n, _, _ in one["lines"][start:start + len(wanted)] if side == "RIGHT"]
                return (new[0], new[-1]) if new else (None, None)
    return None
