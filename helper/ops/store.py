"""The saved reviews, as the helper reads them: the shared review format, checked by format/check_review.py.

Only the reviewer writes the reviews folder. What the helper itself keeps is apart from it. A review is handed on in the shape the requests work with: meta, verdict, findings, comments, coverage.
"""
import contextlib
import fcntl
import importlib.util
import json
import os
import re
import datetime
import time
import tempfile
from pathlib import Path

NAME = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._-]{0,119}$")
URL = re.compile(r"^https://github\.com/([^/]+)/([^/]+)/pull/(\d+)$", re.I)
MAX_FILE_BYTES = 5 * 1024 * 1024
UNREADABLE_MAX = 20


class ReviewError(Exception):
    pass


_checker = []


def checker():
    if not _checker:
        here = os.path.dirname(os.path.abspath(__file__))
        spec = importlib.util.spec_from_file_location("check_review", os.path.join(here, "..", "..", "format", "check_review.py"))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _checker.append(mod)
    return _checker[0]


def reviews_folder():
    return Path(os.path.expanduser("~/.local/share/ai-pr-review/reviews"))


def state_folder():
    return Path(os.path.expanduser("~/.local/state/ai-pr-review"))


def read_json(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def write_atomic(path, data):
    os.makedirs(os.path.dirname(str(path)), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(str(path)), prefix=".tmp-")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, str(path))


def load(path):
    """The review as the format has it, checked. Raises ReviewError with why it cannot be read."""
    return load_counted(path)[0]


def load_counted(path):
    """(review, how many of the file's findings could not be shown)."""
    try:
        with open(path, "rb") as f:
            raw = f.read(MAX_FILE_BYTES + 1)
    except OSError:
        raise ReviewError("the file could not be opened")
    try:
        review = checker().parse(raw)
        written = len(checker().items(review, "findings"))
        review, _ = checker().shown(review)
    except checker().Unreadable as err:
        if str(err) == "newer":
            raise ReviewError("This review was saved by a newer version. Update the extension to see it.")
        raise ReviewError(str(err))
    except Exception:
        raise ReviewError("the file could not be read")
    return review, written - len(review["findings"])


def named_pr(path):
    """The match of URL on the pull request a file that cannot be read says it is of, or None."""
    try:
        with open(path, "rb") as f:
            raw = f.read(MAX_FILE_BYTES)
    except OSError:
        return None
    try:
        return URL.match(json.loads(raw)["pr"])
    except (ValueError, KeyError, TypeError, RecursionError):
        hit = re.search(rb'"pr"\s*:\s*"(https://github\.com/[^"\\]+)"', raw)
    return URL.match(hit.group(1).decode("utf-8", "replace")) if hit else None


VERDICTS = {"approve": "Approve", "comment": "Comment", "request_changes": "Request changes"}


def shaped(data):
    """A checked review in the shape the requests read."""
    owner, repo, pr = URL.match(data["pr"]).groups()
    findings, comments = [], []
    for found in data.get("findings") or []:
        convention = found.get("convention") or {}
        finding = {"id": found["id"], "headline": found.get("title") or "", "path": found.get("path") or "", "line": found.get("line"),
                   "start_line": found.get("start_line"), "convention": convention.get("title") or "",
                   "convention_text": convention.get("text") or "", "convention_url": convention.get("url") or ""}
        findings.append(finding)
        comments.append({"finding": found["id"], "body": found.get("body") or "", "path": finding["path"], "line": finding["line"],
                         "start_line": finding["start_line"], "side": found.get("side") or "RIGHT",
                         "comment": found.get("comment")})
    files = data.get("files") or {}
    unread = [{"path": f["path"], "read": False, "reason_not_read": f.get("why") or ""} for f in files.get("not_read") or []]
    report = {"meta": {"owner": owner, "repo": repo, "pr": int(pr), "head_sha": data["head_sha"].lower(), "base_sha": "", "title": ""},
              "review_key": data["id"], "created_at": data["created_at"], "state": data["state"],
              "verdict": {"decision": VERDICTS.get(data.get("verdict"), ""), "counts": {}},
              "findings": findings, "comments": comments, "summary": {"text": data.get("summary") or ""},
              "ticket": data.get("ticket"), "shared": data}
    if files:
        report["coverage"] = {"files": unread, "total": files.get("total")}
    return report


def read_review(path):
    data, left_out = load_counted(path)
    return dict(shaped(data), left_out=left_out)


def files(folder):
    try:
        names = sorted(os.listdir(str(folder)))
    except OSError:
        return []
    out = []
    for name in names:
        if name.endswith(".json") and NAME.fullmatch(name[:-5]):
            path = os.path.join(str(folder), name)
            if os.path.isfile(path) and not os.path.islink(path):
                out.append(path)
    return out


def list_reviews(repo=None, pr=None, folder=None, unreadable=None):
    """One row per review that can be read, newest first. A file that cannot be read has no row:
    given a list as `unreadable`, those of this pull request are added to it as {file, reason}."""
    def wanted(hit):
        return ((not repo or (hit.group(1) + "/" + hit.group(2)).lower() == repo.lower())
                and (pr is None or int(hit.group(3)) == int(pr or 0)))
    rows = []
    for path in files(folder or reviews_folder()):
        try:
            data = load(path)
        except ReviewError as err:
            if unreadable is not None and len(unreadable) < UNREADABLE_MAX:
                hit = named_pr(path)
                if hit and wanted(hit):
                    unreadable.append({"file": os.path.basename(path), "reason": str(err)[:200]})
            continue
        hit = URL.match(data["pr"])
        if not wanted(hit):
            continue
        rid = os.path.basename(path)[:-5]
        rows.append({"id": rid, "repo": hit.group(1) + "/" + hit.group(2), "pr": int(hit.group(3)),
                     "head_sha": data["head_sha"].lower(), "created_at": data["created_at"], "state": data["state"],
                     "key": data["id"], "verdict": VERDICTS.get(data.get("verdict"), ""),
                     "findings": len(data.get("findings") or [])})
    rows.sort(key=lambda r: (r["created_at"], r["id"]), reverse=True)
    return rows


def fullness(row):
    """Ranks the reviews of one commit: a finished one first, then the newest."""
    return (row.get("state", "done") == "done", str(row.get("created_at") or ""), str(row.get("id") or ""))


def pick_review(rows, head_sha=""):
    """(row, matches_head): the newest finished review made at head_sha, else the newest finished one."""
    rows = [r for r in rows if r.get("state", "done") == "done"]
    if not rows:
        return None, False
    same = [r for r in rows if r.get("head_sha") == head_sha] if head_sha else []
    best = max(same or rows, key=fullness)
    return best, bool(same)


def data_folder():
    return Path(os.path.expanduser("~/.local/share/ai-pr-review"))


@contextlib.contextmanager
def locked(folder):
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    with open(folder / ".lock", "a") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def read_comments(path):
    """The entries of a comment file. One that cannot be read is renamed, never overwritten. Call it under the lock."""
    if not path.exists():
        return {}
    data = read_json(path)
    found = data.get("comments") if isinstance(data, dict) else None
    if isinstance(found, dict):
        return found
    os.replace(path, "%s.broken-%d" % (path, time.time()))
    return {}


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
