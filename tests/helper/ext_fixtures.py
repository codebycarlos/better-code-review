"""Shared set-up for the helper's tests: a temporary HOME holding reviews in the shared format."""
import json
import os
import re
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
NOT_NAME = re.compile(r"[^A-Za-z0-9._-]+")


def file_name(review_id):
    return NOT_NAME.sub("-", review_id).strip("-.")[:120]


def shared_review(report, adds=None):
    """A short invented report as the shared review format has it."""
    meta = report.get("meta") or {}
    owner, repo, number, head = meta.get("owner"), meta.get("repo"), meta.get("pr"), str(meta.get("head_sha") or "")
    if not (owner and repo and number and head):
        return None
    comments = {str(c.get("finding")): c for c in report.get("comments") or []}
    results = (adds or {}).get("findings") or {}
    findings = []
    for found in report.get("findings") or []:
        comment = comments.get(str(found.get("id"))) or {}
        out = {"id": str(found.get("id")), "body": comment.get("body") or found.get("body") or found.get("headline") or "No text."}
        if found.get("headline"):
            out["title"] = found["headline"][:200]
        path = comment.get("path") or found.get("path")
        if path:
            out["path"] = path
            line, start = (comment.get(k) or found.get(k) for k in ("line", "start_line"))
            if line:
                out["line"] = line
                if start and start < line:
                    out["start_line"] = start
                if comment.get("side"):
                    out["side"] = comment["side"]
        if found.get("convention") and found["convention"].lower() != "general":
            out["convention"] = {"title": found["convention"][:200]}
            if found.get("convention_text"):
                out["convention"]["text"] = found["convention_text"][:4000]
        record = results.get(out["id"])
        if record:
            out["comment"] = {"result": {"added": "added", "skipped": "already_there"}.get(record.get("result"), "not_added")}
        findings.append(out)
    key = report.get("review_key") or "%s/%s#%s@%s" % (owner, repo, number, head[:7])
    review = {"format": 1, "id": key, "pr": "https://github.com/%s/%s/pull/%d" % (owner, repo, int(number)),
              "head_sha": head, "created_at": report["created_at"], "state": "done", "findings": findings}
    summary = (report.get("summary") or {}).get("text")
    if summary:
        review["summary"] = summary
    decision = str((report.get("verdict") or {}).get("decision") or "").lower().replace("changes_requested", "request_changes").replace(" ", "_")
    if decision in ("approve", "comment", "request_changes"):
        review["verdict"] = decision
    return review

CREATED = "2026-12-20T10:00:00Z"


def temp_home(case, **env):
    """Points HOME at a new folder for this test and puts the environment back after. Returns the folder."""
    tmp = tempfile.TemporaryDirectory()
    case.addCleanup(tmp.cleanup)
    old = os.environ.copy()
    case.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
    home = Path(tmp.name).resolve() / "home"
    home.mkdir()
    os.environ.update(HOME=str(home), **env)
    return home


def reviews_folder(home):
    return Path(home) / ".local" / "share" / "ai-pr-review" / "reviews"


def state_folder(home):
    return Path(home) / ".local" / "state" / "ai-pr-review"


def put(home, report, name=None, adds=None):
    """Writes an old-shape report as a shared review file. Returns the file's name without .json."""
    report = dict({"created_at": CREATED}, **report)
    review = shared_review(report, adds)
    assert review, "the report has no pull request or commit"
    to = reviews_folder(home) / ((name or file_name(review["id"])) + ".json")
    to.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    to.write_text(json.dumps(review, ensure_ascii=False, indent=1), encoding="utf-8")
    return to.stem


def put_run(home, folder, name=None, created=CREATED):
    """The same for an old run folder (report.json with start.json)."""
    folder = Path(folder)
    report = json.loads((folder / "report.json").read_text())
    try:
        start = json.loads((folder / "start.json").read_text())
    except OSError:
        start = {}
    report["meta"] = dict(start, **(report.get("meta") or {}))
    report.setdefault("created_at", created)
    return put(home, report, name or folder.name)
