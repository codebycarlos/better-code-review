"""The saved reviews, as the helper reads them: the shared review format, checked by format/check_review.py.

Only the reviewer writes the reviews folder. What the helper itself keeps is apart from it: notes in the comments folder
beside it, and the archived flag, runs and caches in the state folder. A review is handed on in the shape the requests work with: meta, verdict, findings, comments, coverage.
"""
import contextlib
import datetime
import fcntl
import importlib.util
import json
import os
import re
import tempfile
import time
from pathlib import Path

FULL_PARTS = ("walkthrough", "story", "coverage")
NAME = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._-]{0,119}$")
URL = re.compile(r"^https://github\.com/([^/]+)/([^/]+)/pull/(\d+)$", re.I)
MAX_FILE_BYTES = 5 * 1024 * 1024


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
    except OSError as err:
        raise ReviewError(str(err))
    try:
        review, _ = checker().read_review(raw)
    except checker().Unreadable as err:
        if str(err) == "newer":
            raise ReviewError("This review was saved by a newer version. Update the extension to see it.")
        raise ReviewError(str(err))
    return review, len(checker().parse(raw).get("findings") or []) - len(review["findings"])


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
    conventions = data.get("conventions")
    report = {"meta": {"owner": owner, "repo": repo, "pr": int(pr), "head_sha": data["head_sha"].lower(), "base_sha": "", "title": ""},
              "review_key": data["id"], "created_at": data["created_at"], "state": data["state"],
              "verdict": {"decision": VERDICTS.get(data.get("verdict"), ""), "counts": {}},
              "findings": findings, "comments": comments, "summary": {"text": data.get("summary") or ""},
              "ran": {"not_run": [{"type": c["name"], "reason": c.get("note") or c["state"]}
                                  for c in data.get("checks") or [] if c["state"] != "ran"]},
              "shared": data}
    if files:
        report["coverage"] = {"files": unread, "total": files.get("total")}
    if conventions:
        report["ledger"] = {"ran": conventions["state"] == "used", "rules": conventions.get("count")}
    return report


def read_review(path):
    data, left_out = load_counted(path)
    return dict(shaped(data), left_out=left_out)


def parts_of(report):
    return ["coverage"] if report.get("coverage") else []


def is_restored(report):
    return False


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


def list_reviews(repo=None, pr=None, folder=None):
    """One row per review that can be read, newest first. A file that cannot be read has no row."""
    rows = []
    for path in files(folder or reviews_folder()):
        try:
            data = load(path)
        except ReviewError:
            continue
        owner, name, number = URL.match(data["pr"]).groups()
        slug = owner + "/" + name
        if (repo and slug.lower() != repo.lower()) or (pr is not None and int(number) != int(pr or 0)):
            continue
        rid = os.path.basename(path)[:-5]
        rows.append({"id": rid, "repo": slug, "pr": int(number), "title": "", "head_sha": data["head_sha"].lower(),
                     "created_at": data["created_at"], "state": data["state"], "key": data["id"],
                     "verdict": VERDICTS.get(data.get("verdict"), ""), "findings": len(data.get("findings") or []),
                     "parts": ["coverage"] if data.get("files") else [], "restored": False,
                     "archived": flags(rid)["archived"]})
    rows.sort(key=lambda r: (r["created_at"], r["id"]), reverse=True)
    return rows


def fullness(row):
    """Ranks the reviews of one commit: a finished one first, then the newest."""
    return (row.get("state", "done") == "done", str(row.get("created_at") or ""), str(row.get("id") or ""))


def pick_review(rows, head_sha=""):
    """(row, matches_head): the newest finished review made at head_sha, else the newest finished one."""
    if not rows:
        return None, False
    same = [r for r in rows if r.get("head_sha") == head_sha] if head_sha else []
    best = max(same or rows, key=fullness)
    return best, bool(same)


def data_folder():
    return Path(os.path.expanduser("~/.local/share/ai-pr-review"))


def notes_path(rid):
    """What the helper keeps about a whole review: the archived flag."""
    return state_folder() / "notes" / (rid + ".json")


def flags(rid):
    data = read_json(notes_path(rid), {})
    data = data if isinstance(data, dict) else {}
    return {"archived": data.get("archived") is True, "archived_at": str(data.get("archived_at") or "")}


def comments_path(rid):
    """The comment file of the pull request a review is of, or None when the review cannot be read."""
    try:
        owner, repo, pr = URL.match(load(reviews_folder() / (rid + ".json"))["pr"]).groups()
    except ReviewError:
        return None
    return data_folder() / "comments" / ("%s__%s__%s.json" % (owner, repo, pr))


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


def save_flags(rid, state):
    if state["archived"]:
        write_atomic(notes_path(rid), state)
    elif notes_path(rid).exists():
        notes_path(rid).unlink()


def read_notes(rid, folder=None):
    """{"notes": {finding id: text}, "archived": bool, "archived_at": str}. Notes are in the pull request's comment file,
    under "finding:<review id>/<finding id>". Notes found in the state folder are moved there first."""
    path, mark = comments_path(rid), "finding:%s/" % rid
    if path is None:
        return dict(flags(rid), notes={})
    with locked(path.parent):
        entries = read_comments(path)
        before = read_json(notes_path(rid), {})
        old = before.get("notes") if isinstance(before, dict) else None
        if isinstance(old, dict):
            for key, text in old.items():
                if isinstance(text, str) and text:
                    entries.setdefault(mark + key, {"note": text, "updated_at": now()})
            write_atomic(path, {"schema": 1, "comments": entries})
            save_flags(rid, flags(rid))
    notes = {k[len(mark):]: v["note"] for k, v in entries.items() if k.startswith(mark) and isinstance(v, dict) and v.get("note")}
    return dict(flags(rid), notes=notes)


def write_notes(rid, notes=None, archived=None, folder=None):
    read_notes(rid)
    path, mark = comments_path(rid), "finding:%s/" % rid
    if notes is not None and path is not None:
        with locked(path.parent):
            entries = read_comments(path)
            for key in [k for k in entries if k.startswith(mark) and k[len(mark):] not in notes]:
                del entries[key]
            for key, text in notes.items():
                if isinstance(text, str) and text:
                    entry = entries.get(mark + key) or {}
                    if entry.get("note") != text:
                        entries[mark + key] = dict(entry, note=text, updated_at=now())
            write_atomic(path, {"schema": 1, "comments": entries})
    if archived is not None:
        save_flags(rid, {"archived": bool(archived), "archived_at": now() if archived else ""})
    return read_notes(rid)
