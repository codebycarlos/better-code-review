"""Requests that read saved reviews: list_reviews and get_review. Read-only: nothing here writes a file.

get_review reads a review by its id, or by the key a pending comment's marker holds (`review_key` with the pull request).

list_reviews also says which review to show (`pick`): the newest finished one, made at the commit on the page if one was.
"""
import json
import os

from ops import HostError, SHA, read_report, review_id_of, review_path, review_store, reviews_dir

CALLERS = {"list_reviews": ("github", "extension"), "get_review": ("github", "extension")}
PAGE_BYTES = 600000                                  # one reply must stay under Chrome's 1 MB limit
LIMITS = {"headline": 300, "body": 65536, "convention": 300, "word": 40, "id": 120, "rule_text": 4000, "reason": 600}
KEY_MAX = 200


def clip(value, key):
    return (value if isinstance(value, str) else "")[:LIMITS[key]]


def sha_of(value):
    """A 40-character commit sha, or empty text for anything else."""
    text = str(value or "")
    return text if SHA.fullmatch(text) else ""


def page_bytes():
    return int(os.environ.get("REVIEW_EXT_PAGE_BYTES") or PAGE_BYTES)


def allowed(msg, op):
    if not isinstance(msg, dict) or msg.get("caller") not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def list_reviews(msg):
    """The reviews of one pull request, and `pick`: the id of the one to show for `head` (the commit on the page)."""
    allowed(msg, "list_reviews")
    unreadable = []
    found = find_reviews(msg, unreadable)
    given = str(msg.get("head") or "")
    row, same = pick(found["reviews"], given if SHA.fullmatch(given) else "")
    return {"reviews": found["reviews"], "pick": row["id"] if row else "", "pick_matches_head": same, "unreadable": unreadable}


def pick(rows, head):
    """(row, matches_head): the review to show for `head`, by the store's one rule (review_store.pick_review)."""
    return review_store().pick_review(rows, head)


def find_reviews(msg, unreadable=None):
    """The reviews of one pull request, with no caller check: for the helper's own modules (status.py)."""
    base = reviews_dir()
    if not os.path.isdir(base):
        return {"reviews": []}
    store = review_store()
    want = (str(msg.get("owner", "")), str(msg.get("repo", "")), str(msg.get("pr", "")))
    out = []
    for row in store.list_reviews("%s/%s" % (want[0], want[1]), want[2], base, unreadable):
        head = str(row.get("head_sha") or "")
        out.append({"id": row["id"], "owner": want[0], "repo": want[1], "pr": want[2], "head_sha": head if SHA.fullmatch(head) else "",
                    "created_at": row.get("created_at") or "", "findings": row.get("findings") or 0,
                    "state": row["state"]})
    return {"reviews": out}


def positive(value):
    return value if isinstance(value, int) and not isinstance(value, bool) and value > 0 else None


def slim(finding, comment):
    """One finding as the extension reads it. Every string is cut to a length and empty when the review holds none."""
    comment = comment or {}
    line = positive(finding.get("line")) or positive(comment.get("line"))
    start = positive(comment.get("start_line")) or positive(finding.get("start_line"))
    result = comment.get("comment")
    lost = {"not_added": True} if isinstance(result, dict) and result.get("result") == "not_added" else {}
    return {**lost, "id": str(finding.get("id")), "path": str(finding.get("path") or ""),
            "line": line, "start_line": start if line and start and start < line else None,
            "side": "LEFT" if comment.get("side") == "LEFT" else "RIGHT",
            "headline": clip(finding.get("headline"), "headline"), "body": clip(comment.get("body"), "body"),
            "convention": clip(finding.get("convention"), "convention"),
            "convention_text": clip(finding.get("convention_text"), "rule_text")}


COVERAGE_ROWS = 4000                                 # most rows of coverage sent: every unread file first, then the read ones
COVERAGE_BYTES = 200000


def slim_coverage(report):
    """The files the review read or did not, for the chips on Files changed: [{path, read, reason_not_read}], or None without coverage."""
    raw = report.get("coverage")
    files = raw.get("files") if isinstance(raw, dict) else None
    if not isinstance(files, list):
        return None
    rows = [{"path": f["path"][:300], "read": f.get("read") is not False, "reason_not_read": clip(f.get("reason_not_read"), "headline")}
            for f in files if isinstance(f, dict) and isinstance(f.get("path"), str) and f["path"]]
    rows.sort(key=lambda r: r["read"])               # a stable sort: the unread rows come first
    out, size = [], 2
    for row in rows[:COVERAGE_ROWS]:
        cost = len(json.dumps(row)) + 1
        if size + cost > COVERAGE_BYTES:
            break
        out.append(row)
        size += cost
    return out


def key_of(path, report):
    """The key the markers of a review hold: its review_key, else its id."""
    return str(report.get("review_key") or review_id_of(path))


def by_key(msg):
    """(path, report) of the saved review a marker names: the review of this pull request whose key is `review_key`.
    Of two with that key the fullest wins, then the newest, as pick_review ranks them. A key no review holds is review-missing."""
    key = msg.get("review_key")
    if not isinstance(key, str) or not key or len(key) > KEY_MAX:
        raise HostError("bad-message", "review_key must be the key a marker holds")
    for row in sorted(find_reviews(msg)["reviews"], key=review_store().fullness, reverse=True):
        try:
            path = review_path(row["id"])
            report = read_report(path)
        except HostError:
            continue
        if key_of(path, report) == key:
            return path, report
    raise HostError("review-missing", key[:150])


def get_review(msg):
    """The verdict, the head commit and one page of findings (with their drafted comment text). Never pr.diff.
    `review_id` names the review. With no id, `review_key` with `owner`, `repo` and `pr` does."""
    allowed(msg, "get_review")
    if msg.get("review_key") is not None and not msg.get("review_id"):
        path, report = by_key(msg)
    else:
        path = review_path(msg.get("review_id"))
        report = read_report(path)
    offset = msg.get("offset", 0)
    if not isinstance(offset, int) or isinstance(offset, bool) or offset < 0:
        raise HostError("bad-message", "offset must be a whole number from 0")
    meta = report.get("meta") if isinstance(report.get("meta"), dict) else {}
    verdict = report.get("verdict") if isinstance(report.get("verdict"), dict) else {}
    comments = {str(c.get("finding")): c for c in report.get("comments") or [] if isinstance(c, dict)}
    every = [f for f in report.get("findings") or [] if isinstance(f, dict) and f.get("id")]
    coverage = slim_coverage(report) if offset == 0 else None
    page, size, i = [], 2 + (len(json.dumps(coverage)) if coverage else 0), offset
    while i < len(every):
        row = slim(every[i], comments.get(str(every[i]["id"])))
        cost = len(json.dumps(row)) + 1
        if page and size + cost > page_bytes():
            break
        page.append(row)
        size += cost
        i += 1
    key = key_of(path, report)[:120]
    header = {"id": review_id_of(path), "key": key, "head_sha": sha_of(meta.get("head_sha")),
              "created_at": clip(report.get("created_at"), "word")}
    reply = {"review": header,
             "verdict": {"decision": str(verdict.get("decision") or "")[:40], "counts": verdict.get("counts") if isinstance(verdict.get("counts"), dict) else {}},
             "findings": page, "next": i if i < len(every) else None, "total": len(every), "left_out": report.get("left_out") or 0}
    if coverage is not None:
        reply["coverage"] = coverage
    return reply


OPS = {"list_reviews": list_reviews, "get_review": get_review}
