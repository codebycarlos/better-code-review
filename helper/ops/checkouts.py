"""Where your copies of a pull request's repository are, for Open in editor.

    find_checkouts {owner, repo, pr}
        folders      the full path of each clone in your home folder that has the repository as a git remote. Often one, maybe none

It reads folder names and `.git/config`, and nothing else. The look is short: a few levels deep, for a few seconds. What it finds is
kept for a week in <state folder>/cache, and a folder that has gone since is looked for again.
"""
import os
import re
import sys
import time

from ops import HostError, pull
from ops.checks import cache_read, cache_write

CALLERS = {"find_checkouts": ("github", "extension")}
DEPTH = 5
SECONDS = 3
KEEP = 7 * 24 * 3600
MOST = 10
SKIP = {"node_modules", "Library", "Applications", "Movies", "Music", "Pictures", "Public", "venv", "vendor", "target", "dist", "build", "__pycache__"}
# macOS asks before a program reads these, so they are read only when nothing was found elsewhere
ASKS = ("Documents", "Desktop", "Downloads")


def is_clone(folder, repo):
    """Whether this folder is a clone with github.com/<repo> as one of its remotes, by any kind of address."""
    try:
        with open(os.path.join(folder, ".git", "config"), encoding="utf-8", errors="replace") as handle:
            text = handle.read(100000)
    except OSError:
        return False
    # github.com-work is a host name of your own from ~/.ssh/config
    address = r"^\s*url\s*=\s*\S*\bgithub\.com[^/:\s]*(:\d+)?[:/]/*%s(\.git)?/?\s*$" % re.escape(repo)
    return re.search(address, text, re.I | re.M) is not None


def search(roots, repo, skip, until):
    """Nearest folders first, so a clone near the home folder is found even when the time runs out."""
    found, level = [], roots
    for _ in range(DEPTH):
        below = []
        for folder in level:
            if time.monotonic() > until or len(found) >= MOST:
                return found
            try:
                with os.scandir(folder) as entries:
                    inside = sorted(e.path for e in entries if not e.name.startswith(".") and e.name not in skip and e.is_dir(follow_symlinks=False))
            except OSError:
                continue
            found += [path for path in inside if is_clone(path, repo)]
            below += inside
        level = below
    return found[:MOST]


def find_checkouts(msg):
    if msg.get("caller") not in CALLERS["find_checkouts"]:
        raise HostError("not-allowed", "find_checkouts is not open to this caller.")
    owner, name, _ = pull.target(msg)
    repo = ("%s/%s" % (owner, name)).lower()
    kept = (cache_read("checkouts", repo, KEEP) or {}).get("folders") or []
    if kept and all(is_clone(folder, repo) for folder in kept):
        return {"folders": kept}
    home, until = os.path.expanduser("~"), time.monotonic() + SECONDS
    asks = ASKS if sys.platform == "darwin" else ()
    found = search([home], repo, SKIP.union(asks), until) or search([os.path.join(home, one) for one in asks], repo, SKIP, until)
    if found:
        cache_write("checkouts", repo, {"folders": found})
    return {"folders": found}


OPS = {"find_checkouts": find_checkouts}
