"""The request that sizes the pull request's files and finds the ones whose change is only mechanical: mechanical.

It reads the review's checkout (the folder the review names, else the local clone of its repository under ~/Code) with git,
read-only: `git diff` between two commits and `git cat-file` for a file's two versions. It never fetches, checks out, writes to
the checkout or calls a model. A file is mechanical when its change is one of:

    renamed   the file moved to a new path and its content is the same (or the same apart from spacing)
    format    the content is the same once all spacing and line breaks are taken out
    moved     every changed line was moved: removed in one place and added in another, in this file or another one (git's --color-moved; blank lines do not count)

    mechanical {review_id}
        files        [{path, old_path, added, deleted, binary, kind}] one row per changed file, kind "" when the change is not mechanical
        mechanical   how many files have a kind
        lines        how many changed lines those files hold
        base, head   the commits compared (the base is the fork point)
        partial      true when a limit stopped the search for mechanical files early
        unavailable  why nothing was read, in plain words, or ""
        cached       true when the answer is kept from an earlier look

It is bounded: 400 files, 6 MB of diff, 300 KB per file version and 25 seconds. The answer is kept for ten minutes, keyed by the
checkout and the two commits. Who may call it (the CALLERS table): a GitHub tab (`caller` "github") and the extension's own pages
(`caller` "extension").
"""
import os
import re
import shutil
import subprocess
import time

from ops import SHA, HostError, read_report, review_path
from ops import start
from ops.checks import cached
from ops.local import checkout_of, no_checkout

CALLERS = {"mechanical": ("github", "extension")}
FILES_MAX = 400
DIFF_BYTES = 6000000
BLOB_BYTES = 300000
TIMEOUT = 20
BUDGET = 25
TTL = 600
REF = re.compile(r"^[A-Za-z0-9._/@+#-]{1,255}$")
NUMSTAT = re.compile(r"^(\d+|-)\t(\d+|-)\t(.*)$", re.S)
HEADER = "\x1b[1mdiff --git "
LINE = re.compile(r"^\x1b\[([0-9;]*)m([+-])")
ANSI = re.compile(r"\x1b\[[0-9;]*m")
OLD_MOVED, NEW_MOVED = "1;35", "1;36"
COLORS = ["-c", "color.diff.oldMoved=bold magenta", "-c", "color.diff.newMoved=bold cyan", "-c", "color.diff.meta=bold", "-c", "color.diff.old=red", "-c", "color.diff.new=green"]
SAFE = ["-c", "core.fsmonitor=false", "-c", "diff.noprefix=false", "-c", "diff.mnemonicPrefix=false", "-c", "diff.renames=true"]


def allowed(msg, op):
    caller = msg.get("caller") if isinstance(msg, dict) else None
    if caller not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


class Git:
    """git in one checkout, read-only. Every call is bounded by the clock the whole request shares."""

    def __init__(self, root):
        self.root = root
        self.exe = shutil.which("git", path=start.search_path())
        self.deadline = time.monotonic() + BUDGET

    def late(self):
        return time.monotonic() > self.deadline

    def run(self, args, limit=DIFF_BYTES):
        """(stdout bytes, exit code); stdout is cut at limit + 1 bytes. A git that cannot start or is out of time is exit code 127."""
        if self.exe is None:
            return b"", 127
        left = self.deadline - time.monotonic()
        if left <= 0:
            return b"", 127
        env = dict(os.environ, PATH=start.search_path(), GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0", LC_ALL="C")
        command = [self.exe, "-C", self.root] + SAFE + args
        try:
            done = subprocess.run(command, capture_output=True, timeout=min(TIMEOUT, left), stdin=subprocess.DEVNULL, env=env)
        except (OSError, subprocess.SubprocessError):
            return b"", 127
        return done.stdout[:limit + 1], done.returncode

    def has(self, rev):
        return self.run(["cat-file", "-e", rev + "^{commit}"])[1] == 0

    def one(self, args):
        out, code = self.run(args, 4096)
        return out.decode("utf-8", "replace").strip() if code == 0 else ""


def safe_ref(value):
    text = value.strip() if isinstance(value, str) else ""
    fits = REF.fullmatch(text) is not None
    dashed = text.startswith("-")
    safe = fits and not dashed
    return text if safe else ""


def commits_of(git, meta):
    """(base commit, head commit), or (None, why not). The head is the review's commit; the base is where the branch left the base branch."""
    head = str(meta.get("head_sha") or "")
    if not SHA.fullmatch(head):
        return None, "The review names no commit."
    if not git.has(head):
        return None, "The reviewed commit is not in the checkout on this machine."
    named = safe_ref(meta.get("base"))
    for name in (str(meta.get("base_sha") or ""), "origin/" + named, named):
        usable = safe_ref(name) != ""
        if not usable:
            continue
        if git.has(name):
            fork = git.one(["merge-base", name, head])
            return (fork if SHA.fullmatch(fork) else name), head
    return None, "The base branch is not in the checkout on this machine."


def numstat_rows(raw):
    """[(added, deleted, path, old path or "")] from `git diff --numstat -z`; a binary file has added and deleted None."""
    tokens = raw.decode("utf-8", "replace").split("\0")
    rows, i = [], 0
    while i < len(tokens):
        found = NUMSTAT.match(tokens[i])
        i += 1
        if found is None:
            continue
        added, deleted, path = found.group(1), found.group(2), found.group(3)
        old = ""
        if path == "":
            if i + 1 < len(tokens):
                old, path = tokens[i], tokens[i + 1]
                i += 2
        rows.append((None if added == "-" else int(added), None if deleted == "-" else int(deleted), path, old))
    return rows


def status_rows(raw):
    """{path: (status letter, similarity, old path)} from `git diff --name-status -z`."""
    tokens = raw.decode("utf-8", "replace").split("\0")
    found, i = {}, 0
    while i < len(tokens):
        status = tokens[i]
        i += 1
        if not status:
            continue
        pair = status[0] in "RC"
        names = tokens[i:i + 2] if pair else tokens[i:i + 1]
        i += len(names)
        if names:
            similarity = int(status[1:]) if status[1:].isdigit() else 0
            found[names[-1]] = (status[0], similarity, names[0] if pair else "")
    return found


def squeezed(text):
    return re.sub(r"\s+", "", text)


def version(git, rev, path):
    """The text of a file at a commit, or None when it is missing, binary or too big."""
    out, code = git.run(["cat-file", "blob", "%s:%s" % (rev, path)], BLOB_BYTES)
    if code != 0:
        return None
    if len(out) > BLOB_BYTES:
        return None
    if b"\0" in out:
        return None
    return out.decode("utf-8", "replace")


def same_but_spacing(git, base, head, old_path, path):
    before, after = version(git, base, old_path), version(git, head, path)
    if before is None:
        return False
    if after is None:
        return False
    return squeezed(before) == squeezed(after)


def moved_counts(git, base, head, paths):
    """{path: (changed lines, moved lines)} from one colored diff. {} when the diff cannot be read or does not line up with paths."""
    out, code = git.run(COLORS + ["diff", "--color=always", "--color-moved=blocks", "--color-moved-ws=allow-indentation-change", "--no-ext-diff", "--no-textconv", "-M",
                                  base + ".." + head, "--"])
    if code != 0:
        return {}
    if len(out) > DIFF_BYTES:
        return {}
    sections, current = [], None
    for line in out.decode("utf-8", "replace").split("\n"):
        if line.startswith(HEADER):
            current = {"header": line[len(HEADER):], "changed": 0, "moved": 0, "hunk": False}
            sections.append(current)
            continue
        if current is not None:
            if ANSI.sub("", line).startswith("@@"):
                current["hunk"] = True
                continue
            if not current["hunk"]:
                continue
        found = LINE.match(line)
        if current is None:
            continue
        if found is None:
            continue
        blank = ANSI.sub("", line)[1:].strip() == ""
        if blank:
            continue
        current["changed"] += 1
        moved = OLD_MOVED if found.group(2) == "-" else NEW_MOVED
        current["moved"] += 1 if found.group(1) == moved else 0
    if len(sections) != len(paths):
        return {}
    for section, path in zip(sections, paths):
        if not ANSI.sub("", section["header"]).endswith(" b/" + path):
            return {}
    return {path: (s["changed"], s["moved"]) for s, path in zip(sections, paths)}


def classify(git, base, head, rows, statuses):
    """The files with their kind. Returns (files, partial)."""
    files = []
    for added, deleted, path, old in rows:
        status = statuses.get(path, ("M", 0, ""))
        files.append({"path": path, "old_path": old or status[2], "added": added or 0, "deleted": deleted or 0, "binary": added is None, "kind": ""})
    pending = []
    for f in files:
        status, similarity, _ = statuses.get(f["path"], ("M", 0, ""))
        pure = similarity == 100
        if f["old_path"]:
            if pure:
                f["kind"] = "renamed"
                continue
        edited = status in ("M", "R")
        textual = not f["binary"]
        if f["added"] + f["deleted"] > 0:
            if edited:
                if textual:
                    pending.append(f)
    partial = False
    for f in pending:
        if git.late():
            partial = True
            break
        source = f["old_path"] or f["path"]
        if same_but_spacing(git, base, head, source, f["path"]):
            f["kind"] = "renamed" if f["old_path"] else "format"
    if git.late():
        return files, True
    counts = moved_counts(git, base, head, [f["path"] for f in files])
    for f in files:
        changed, moved = counts.get(f["path"], (0, 0))
        if f["kind"]:
            continue
        if changed > 0:
            if moved == changed:
                f["kind"] = "moved"
    return files, partial


def read_files(root, meta):
    out = {"files": [], "mechanical": 0, "lines": 0, "base": "", "head": "", "partial": False, "unavailable": ""}
    git = Git(root)
    if git.exe is None:
        out["unavailable"] = "git is not installed."
        return out
    base, head = commits_of(git, meta)
    if base is None:
        out["unavailable"] = head
        return out
    out.update(base=base, head=head)
    span = base + ".." + head
    raw, code = git.run(["diff", "--numstat", "-z", "-M", "--no-ext-diff", "--no-textconv", span, "--"])
    status, status_code = git.run(["diff", "--name-status", "-z", "-M", "--no-ext-diff", "--no-textconv", span, "--"])
    if max(code, status_code) != 0:
        out["unavailable"] = "git could not compare the two commits."
        return out
    rows = numstat_rows(raw)
    files, partial = classify(git, base, head, rows[:FILES_MAX], status_rows(status))
    marked = [f for f in files if f["kind"] != ""]
    stopped = [len(rows) > FILES_MAX, partial]
    out.update(files=files, mechanical=len(marked), lines=sum(f["added"] + f["deleted"] for f in marked), partial=any(stopped))
    return out


def mechanical(msg):
    allowed(msg, "mechanical")
    path = review_path(msg.get("review_id"))
    report = read_report(path)
    meta = report.get("meta") if isinstance(report.get("meta"), dict) else {}
    root = checkout_of(path, msg.get("code_folder"))
    if root is None:
        return {"files": [], "mechanical": 0, "lines": 0, "base": "", "head": "", "partial": False, "cached": False,
                "unavailable": no_checkout(path).detail}
    key = "%s %s %s %s" % (root, meta.get("head_sha"), meta.get("base_sha"), meta.get("base"))
    return cached("mechanical", key, lambda: read_files(root, meta), TTL)


OPS = {"mechanical": mechanical}
