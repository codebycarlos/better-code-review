"""Requests that read saved reviews: list_reviews and get_review. Read-only: nothing here writes a file.

get_review reads a review by its id, or by the key a pending comment's marker holds (`review_key` with the pull request).

list_reviews also says which review to show (`pick`): for the commit on the page the fullest one, so a review that holds
the walkthrough, the story and the coverage wins over a lighter copy restored from GitHub (review_store.pick_review).
"""
import datetime
import json
import os
import re
import time
from pathlib import Path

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
    """The reviews of one pull request, and `pick`: the id of the one to show for `head` (the commit on the page).

    With `board`, the side panel's cards for every reviewed pull request instead (ops.board).
    """
    allowed(msg, "list_reviews")
    if msg.get("board"):
        if msg.get("caller") != "extension":
            raise HostError("not-allowed", "The pull request list is not open to this caller.")
        return board(msg.get("fresh") is True)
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


# --- the side panel's cards -------------------------------------------------------------------------------------------

BOARD_CACHE = ".panel-cache.json"
BOARD_MAX = 50                                   # pull requests on the board, newest review first
BOARD_BATCH = 25                                 # pull requests in one GraphQL query
FRESH_SECONDS = 60
PRESS_SECONDS = 5                                # the refresh button reads GitHub again after this long
SIGNED_OUT = re.compile(r"auth login|HTTP 401|Bad credentials|not logged", re.I)
GONE = "Could not resolve"
FIELDS = """pullRequest(number: %d) {
  title state isDraft headRefOid mergedAt closedAt updatedAt reviewDecision author { login }
  reviews(last: 60) { nodes { state submittedAt author { login } commit { oid } comments { totalCount } } }
  commits(last: 60) { nodes { commit { oid } } }
  reviewThreads(last: 60) { nodes { isResolved first: comments(first: 1) { nodes { author { login } } }
    last: comments(last: 1) { nodes { createdAt author { login } } } } }
}"""


def many(count, one, more=""):
    return "%d %s" % (count, one if count == 1 else more or one + "s")


def node_list(value):
    return [n for n in ((value or {}).get("nodes") or []) if isinstance(n, dict)]


def login_of(node):
    return str(((node or {}).get("author") or {}).get("login") or "")


def facts_of(pull, viewer):
    """What one card needs of a pull request, from the GraphQL answer."""
    reviews = node_list(pull.get("reviews"))
    mine = [r for r in reviews if login_of(r) == viewer]
    sent = [r for r in mine if r.get("state") in ("APPROVED", "CHANGES_REQUESTED", "COMMENTED")]
    # A later comment does not take back an approval or a request for changes.
    ruled = [r for r in sent if r["state"] != "COMMENTED"]
    newest = sent[-1] if sent else None
    seen = sha_of((newest.get("commit") or {}).get("oid")) if newest else ""
    head = sha_of(pull.get("headRefOid"))
    pushed = 0
    if seen and head and seen != head:
        commits = [(c.get("commit") or {}).get("oid") for c in node_list(pull.get("commits"))]
        pushed = len(commits) - 1 - commits.index(seen) if seen in commits else -1
    own = bool(viewer) and login_of(pull).lower() == viewer.lower()
    waiting = []
    for thread in node_list(pull.get("reviewThreads")):
        first, last = node_list(thread.get("first")), node_list(thread.get("last"))
        if thread.get("isResolved") or not first or not last or login_of(last[0]) == viewer:
            continue
        if own or login_of(first[0]) == viewer:
            waiting.append((login_of(last[0]), str(last[0].get("createdAt") or "")))
    return {"title": str(pull.get("title") or "")[:300], "state": str(pull.get("state") or ""), "own": own,
            "draft": pull.get("isDraft") is True, "merged_at": pull.get("mergedAt") or "", "closed_at": pull.get("closedAt") or "",
            "updated_at": pull.get("updatedAt") or "", "decision": pull.get("reviewDecision") or "",
            "pending": sum(((r.get("comments") or {}).get("totalCount") or 0) for r in mine if r.get("state") == "PENDING"),
            "verdict": (ruled[-1] if ruled else newest)["state"] if newest else "",
            "reviewed_at": (newest.get("submittedAt") or "") if newest else "", "pushed": pushed,
            "replies": len(waiting), "repliers": len({w[0] for w in waiting}), "replied_at": max([w[1] for w in waiting] or [""])}


def ask(batch):
    """(viewer, {key: facts or None}) for [(key, owner, repo, number)], in one GraphQL query."""
    from ops.github import clean_login, gh
    parts = ["p%d: repository(owner: %s, name: %s) { %s }" % (i, json.dumps(o), json.dumps(r), FIELDS % n)
             for i, (_key, o, r, n) in enumerate(batch)]
    query = "query { viewer { login } %s }" % " ".join(parts)
    data = json.loads(gh(["api", "graphql", "-f", "query=" + query])).get("data") or {}
    viewer = clean_login((data.get("viewer") or {}).get("login"))
    found = {}
    for i, (key, _owner, _repo, _number) in enumerate(batch):
        pull = (data.get("p%d" % i) or {}).get("pullRequest")
        found[key] = facts_of(pull, viewer) if isinstance(pull, dict) else None
    return viewer, found


def read_github(batch):
    """The facts of a batch. One repository that is gone fails the whole query, so then each is asked alone."""
    try:
        return ask(batch)[1]
    except RuntimeError as err:
        if GONE not in str(err):
            raise
    found = {}
    for one in batch:
        try:
            found.update(ask([one])[1])
        except RuntimeError as err:
            if GONE not in str(err):
                raise
            found[one[0]] = None
    return found


def why_not(err):
    text = str(err)
    if "not installed" in text:
        return "no-gh"
    return "signed-out" if SIGNED_OUT.search(text) else "offline"


def stale(entry, fresh, now):
    if not entry:
        return True
    age = now - entry["at"]
    if (entry.get("facts") or {}).get("state") == "MERGED":
        return False
    return age >= (PRESS_SECONDS if fresh else FRESH_SECONDS)


def reviewed():
    """[(key, owner, repo, number, rows)] for each pull request with a review or an AI review run, newest first."""
    from ops import start
    pulls = {}
    base = reviews_dir()
    for row in review_store().list_reviews(None, None, base) if os.path.isdir(base) else []:
        owner, _, repo = row["repo"].partition("/")
        key = "%s#%d" % (row["repo"].lower(), row["pr"])
        pulls.setdefault(key, {"who": (owner, repo, row["pr"]), "rows": [], "at": row["created_at"]})["rows"].append(row)
    try:
        names = os.listdir(start.folder())
    except OSError:
        names = []
    for name in names:
        if not name.endswith(".json") or name.startswith("."):
            continue
        record = read_json_file(os.path.join(start.folder(), name))
        owner, repo, number = record.get("owner"), record.get("repo"), record.get("pr")
        if not (isinstance(owner, str) and isinstance(repo, str) and start.NAME.fullmatch(owner) and start.NAME.fullmatch(repo)
                and positive(number)):
            continue
        key = "%s/%s#%d" % (owner.lower(), repo.lower(), number)
        entry = pulls.setdefault(key, {"who": (owner, repo, number), "rows": [], "at": ""})
        entry["at"] = max(entry["at"], str(record.get("started_at") or ""))
    out = [(key, *p["who"], p["rows"]) for key, p in sorted(pulls.items(), key=lambda kv: kv[1]["at"], reverse=True)
           if not p["rows"] or not all(r["archived"] for r in p["rows"])]
    return [one for one in out if start.NAME.fullmatch(one[1]) and start.NAME.fullmatch(one[2])][:BOARD_MAX]


def read_json_file(path):
    data = review_store().read_json(path, {})
    return data if isinstance(data, dict) else {}


def card_of(facts, running, last, findings):
    """(group, headline, detail, at): facts from GitHub and about the run, never words an AI wrote."""
    state = (facts or {}).get("state")
    if state == "MERGED":
        return "done", "Merged", "Merged", facts["merged_at"]
    if state == "CLOSED":
        return "done", "Closed without merging", "Closed", facts["closed_at"]
    if running:
        return "waiting", "AI review running", "Started", running["started_at"]
    if last and last["state"] == "failed":
        return "turn", last["headline"], last["reason"], last["finished_at"] if not last["reason"] else ""
    if not facts:
        return "waiting", "Not checked on GitHub yet", "", ""
    if facts["pending"]:
        return "turn", many(facts["pending"], "pending comment"), "Only you see them", ""
    if facts["replies"]:
        if facts["own"]:
            count = many(facts["replies"], "comment needs", "comments need")
            return "turn", count + " a reply", "From " + many(facts["repliers"], "reviewer"), ""
        return "turn", many(facts["replies"], "reply", "replies") + " to your comments", "Latest reply", facts["replied_at"]
    if facts["own"]:
        if facts["decision"] == "APPROVED":
            return "turn", "Approved", "Ready for you to merge", ""
        if facts["decision"] == "CHANGES_REQUESTED":
            return "turn", "Changes requested", "Last updated", facts["updated_at"]
        return "waiting", "Waiting for a review", "Last updated", facts["updated_at"]
    if facts["verdict"]:
        if facts["pushed"]:
            count = many(facts["pushed"], "commit") if facts["pushed"] > 0 else "new commits"
            return "turn", "Author pushed " + count, "Since your review,", facts["reviewed_at"]
        if facts["verdict"] == "APPROVED":
            return "done", "You approved", "Approved", facts["reviewed_at"]
        did = "You requested changes" if facts["verdict"] == "CHANGES_REQUESTED" else "You commented"
        return "waiting", "Waiting for the author", did, facts["reviewed_at"]
    return "turn", "AI review ready", many(findings, "finding") + ", none sent by you", ""


def board(fresh):
    """The cards, one for each pull request, and when GitHub was last read. An old answer is kept when GitHub cannot be read."""
    from ops import start, status
    store = review_store()
    path = os.path.join(str(store.state_folder()), BOARD_CACHE)
    cache = read_json_file(path)
    pulls = reviewed()
    now = time.time()
    have = {key: entry for key, entry in cache.items() if isinstance(entry, dict) and isinstance(entry.get("at"), (int, float))}
    wanted = [p[:4] for p in pulls if stale(have.get(p[0]), fresh, now)]
    error = ""
    for i in range(0, len(wanted), BOARD_BATCH):
        try:
            found = read_github(wanted[i:i + BOARD_BATCH])
        except (RuntimeError, ValueError, AttributeError) as err:
            error = why_not(err)
            break
        have.update({key: {"at": now, "facts": facts} for key, facts in found.items()})
    if wanted:
        have = {p[0]: have[p[0]] for p in pulls if p[0] in have}
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            store.write_atomic(Path(path), have)
        except OSError:
            pass
    cards = []
    for key, owner, repo, number, rows in pulls:
        stem = "%s-%s-%d" % (owner, repo, number)
        record = start.read_record(stem)
        running, last = status.run_state(stem, rows) if record or (rows and rows[0]["state"] != "done") else (None, None)
        facts = (have.get(key) or {}).get("facts")
        done = [r for r in rows if r["state"] == "done"]
        if not done and not running and not (last and last["state"] == "failed"):
            continue                              # a cancelled run alone: there is nothing to come back to
        group, headline, detail, at = card_of(facts, running, last, done[0]["findings"] if done else 0)
        cards.append({"owner": owner, "repo": repo, "pr": number, "title": facts["title"] if facts else "",
                      "own": bool(facts and facts["own"]), "group": group, "headline": headline, "detail": detail[:200], "at": at,
                      "sort": (facts or {}).get("updated_at") or (rows[0]["created_at"] if rows else "")})
    cards.sort(key=lambda c: c["sort"], reverse=True)
    for card in cards:
        del card["sort"]
    # The age shown is that of the oldest answer still on the board; a merged pull request cannot change.
    ages = [have[p[0]]["at"] for p in pulls if p[0] in have and (have[p[0]].get("facts") or {}).get("state") != "MERGED"]
    checked = min(ages) if ages else (0 if error else now)
    return {"cards": cards, "checked_at": utc(checked) if checked else "", "error": error}


OPS = {"list_reviews": list_reviews, "get_review": get_review}
