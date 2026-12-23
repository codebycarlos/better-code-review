"""Requests that read saved reviews: list_reviews and get_review. Read-only: nothing here writes a file.

get_review reads a review by its id, or by the key a pending comment's marker holds (`review_key` with the pull request).

list_reviews also says which review to show (`pick`): for the commit on the page the fullest one, so a review that holds
the walkthrough, the story and the coverage wins over a lighter copy restored from GitHub (review_store.pick_review).
"""
import datetime
import json
import os

from ops import HostError, RUN_ID, SHA, read_report, review_id_of, review_path, review_store, reviews_dir

CALLERS = {"list_reviews": ("github", "extension"), "get_review": ("github", "extension")}
PAGE_BYTES = 600000                                  # one reply must stay under Chrome's 1 MB limit
LIMITS = {"headline": 300, "body": 4000, "convention": 300, "rule_title": 300, "severity": 40, "tier": 40, "quote": 300, "reason": 600, "summary": 4000,
          "word": 40, "id": 120, "section": 200, "rule_text": 1200, "evidence": 600, "basis": 300}
TYPES_MAX = 8
KEY_MAX = 200


def clip(value, key):
    return (value if isinstance(value, str) else "")[:LIMITS[key]]


def utc(stamp):
    return datetime.datetime.fromtimestamp(stamp, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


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
    found = find_reviews(msg)
    given = str(msg.get("head") or "")
    row, same = pick(found["reviews"], given if SHA.fullmatch(given) else "")
    return {"reviews": found["reviews"], "pick": row["id"] if row else "", "pick_matches_head": same}


def pick(rows, head):
    """(row, matches_head): the review to show for `head`, by the store's one rule (review_store.pick_review)."""
    return review_store().pick_review(rows, head)


def part_names(value):
    store = review_store()
    listed = value if isinstance(value, list) else []
    return [name for name in store.FULL_PARTS if name in listed]


def find_reviews(msg):
    """The reviews of one pull request, with no caller check: for the helper's own modules (status.py)."""
    base = reviews_dir()
    if not os.path.isdir(base):
        return {"reviews": []}
    store = review_store()
    want = (str(msg.get("owner", "")), str(msg.get("repo", "")), str(msg.get("pr", "")))
    out = []
    for row in store.list_reviews("%s/%s" % (want[0], want[1]), want[2], base):
        head = str(row.get("head_sha") or "")
        out.append({"id": row["id"], "owner": want[0], "repo": want[1], "pr": want[2], "head_sha": head if SHA.fullmatch(head) else "",
                    "created_at": row.get("created_at") or "", "findings": row.get("findings") or 0,
                    "parts": part_names(row.get("parts")), "restored": False, "state": row["state"]})
    return {"reviews": out}


def positive(value):
    return value if isinstance(value, int) and not isinstance(value, bool) and value > 0 else None


def words(value, key, most):
    """A list of short strings (the reviewer types of a finding), cut to `most` entries."""
    rows = value if isinstance(value, list) else []
    return [clip(one, key) for one in rows if isinstance(one, str)][:most]


def second_look(finding):
    """(outcome, reason) of the verifier's second look at a finding, empty text for what the review does not record.
    A review may hold them flat (`verifier_outcome`, `verifier_reason`) or in one `verifier` dict."""
    nested = finding.get("verifier") if isinstance(finding.get("verifier"), dict) else {}
    outcome = finding.get("verifier_outcome") or nested.get("outcome")
    reason = finding.get("verifier_reason") or nested.get("reason")
    return clip(outcome, "word"), clip(reason, "reason")


def slim(finding, comment):
    """One finding as the extension reads it. Every string is cut to a length and empty when the review holds none."""
    comment = comment or {}
    line = positive(finding.get("line")) or positive(comment.get("line"))
    start = positive(comment.get("start_line")) or positive(finding.get("start_line"))
    outcome, verifier_reason = second_look(finding)
    return {"id": str(finding.get("id")), "rank": positive(finding.get("rank")), "path": str(finding.get("path") or ""),
            "line": line, "start_line": start if line and start and start < line else None,
            "side": "LEFT" if comment.get("side") == "LEFT" else "RIGHT",
            "tier": clip(finding.get("tier"), "tier"), "nitpick": comment.get("nitpick") is True, "severity": clip(finding.get("severity"), "severity"),
            "headline": clip(finding.get("headline") or finding.get("summary"), "headline"), "body": clip(comment.get("body"), "body"),
            "quote": clip(finding.get("quote"), "quote"),
            "kind": clip(finding.get("kind"), "word"), "types": words(finding.get("types"), "word", TYPES_MAX),
            "ticket_status": clip(finding.get("ticket_status"), "word"),
            "rule_id": clip(finding.get("rule_id"), "word"), "section": clip(finding.get("section"), "section"),
            "rule_title": clip(finding.get("rule_title"), "rule_title"), "convention": clip(finding.get("convention"), "convention"),
            "convention_text": clip(finding.get("convention_text"), "rule_text"), "convention_why": clip(finding.get("convention_why"), "reason"),
            "evidence": clip(finding.get("evidence"), "evidence"), "reason": clip(finding.get("reason"), "reason"),
            "basis": clip(finding.get("basis"), "basis"), "verifier_outcome": outcome, "verifier_reason": verifier_reason,
            "group": clip(finding.get("group"), "id")}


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


def summary_of(report):
    """The review's own summary text."""
    return str((report.get("summary") or {}).get("text") or "")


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
    store = review_store()
    header = {"id": review_id_of(path), "key": key, "head_sha": sha_of(meta.get("head_sha")), "base_sha": sha_of(meta.get("base_sha")),
              "title": str(meta.get("title") or "")[:300], "created_at": clip(report.get("created_at"), "word"),
              "summary": clip(summary_of(report), "summary"), "parts": store.parts_of(report), "restored": store.is_restored(report)}
    reply = {"review": header,
             "verdict": {"decision": str(verdict.get("decision") or "")[:40], "counts": verdict.get("counts") if isinstance(verdict.get("counts"), dict) else {}},
             "findings": page, "next": i if i < len(every) else None, "total": len(every), "left_out": report.get("left_out") or 0}
    if coverage is not None:
        reply["coverage"] = coverage
    return reply


OPS = {"list_reviews": list_reviews, "get_review": get_review}
