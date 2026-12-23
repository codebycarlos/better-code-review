"""The requests behind the side panel's Reviews list: all_reviews, archive and pr_state. Only the extension's own pages may ask.

all_reviews lists every review in the reviews folder, across pull requests, from the store's index (no review is opened).
archive sets or clears the archived flag. The flag lives in the review's notes file, written by store.py,
and never in the review file itself.
pr_state says, per review, whether its pull request is open, merged or closed, which commit is its head now, and whether the
review's comments are on GitHub. It reads GitHub with `gh` and no model. An answer is kept 60 seconds in a file in the state
folder, because Chrome starts a fresh helper for every message and a memory cache would never be hit.
"""
import json
import os
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from ops import HostError, github_comments, SHA, read_report, review_id_of, review_path, review_store, reviews_dir

CALLERS = {"all_reviews": ("extension",), "archive": ("extension",), "pr_state": ("extension",)}
CACHE_SECONDS = 60
CACHE_FILE = ".pr-state-cache.json"
MAX_ROWS = 1500                  # 1500 rows are about 600 KB; Chrome refuses a reply over 1 MB
MAX_IDS = 200
STATE_BATCH = 20
GH_SECONDS = 20
STATES = {"OPEN": "open", "MERGED": "merged", "CLOSED": "closed"}


def allowed(msg, op):
    caller = msg.get("caller") if isinstance(msg, dict) else None
    if caller not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def text(value, limit):
    return (value if isinstance(value, str) else "")[:limit]


def whole(value):
    if isinstance(value, bool):
        return None
    return value if isinstance(value, int) else None


def split_repo(slug):
    parts = str(slug).split("/")
    complete = len(parts) == 2
    if complete:
        complete = bool(parts[0]) and bool(parts[1])
    return (parts[0], parts[1]) if complete else None


def row_of(row):
    """The panel's row for one store row, or None for a review that names no pull request."""
    named = split_repo(row.get("repo"))
    number = whole(row.get("pr"))
    usable = named is not None
    if usable:
        usable = number is not None
    if usable:
        usable = number > 0
    if not usable:
        return None
    head = str(row.get("head_sha") or "")
    held = row.get("parts") if isinstance(row.get("parts"), list) else []
    return {"id": str(row["id"]), "owner": named[0], "repo": named[1], "pr": number, "title": text(row.get("title"), 300),
            "head_sha": head if SHA.fullmatch(head) else "", "created_at": text(row.get("created_at"), 40),
            "verdict": text(row.get("verdict"), 40), "findings": whole(row.get("findings")) or 0, "archived": row.get("archived") is True,
            "parts": [name for name in review_store().FULL_PARTS if name in held], "restored": row.get("restored") is True}


def all_reviews(msg):
    """Every review file in the reviews folder, newest first, archived ones included: one small row each."""
    allowed(msg, "all_reviews")
    base = reviews_dir()
    if not os.path.isdir(base):
        return {"reviews": [], "total": 0}
    rows = [row_of(r) for r in review_store().list_reviews(None, None, base)]
    out = [r for r in rows if r is not None]
    return {"reviews": out[:MAX_ROWS], "total": len(out)}


def id_list(msg):
    ids = msg.get("review_ids")
    good = isinstance(ids, list)
    if good:
        good = 0 < len(ids) <= MAX_IDS
    if good:
        good = all(isinstance(i, str) for i in ids)
    if not good:
        raise HostError("bad-message", "review_ids must be a list of 1 to %d review ids" % MAX_IDS)
    return ids


def archive(msg):
    """Sets the archived flag of each review (archived true) or clears it (false). One bad id does not stop the others."""
    allowed(msg, "archive")
    ids = id_list(msg)
    flag = msg.get("archived")
    if not isinstance(flag, bool):
        raise HostError("bad-message", "archived must be true or false")
    store = review_store()
    base = reviews_dir()
    done, failed = [], []
    for rid in ids:
        try:
            path = review_path(rid)
            if not os.path.isfile(path):
                raise HostError("review-missing", rid)
            store.write_notes(review_id_of(path), archived=flag)
            done.append(rid)
        except HostError as err:
            failed.append({"id": rid[:120], "state": err.state})
        except store.ReviewError as err:
            failed.append({"id": rid[:120], "state": "review-missing", "detail": str(err)[:150]})
        except OSError as err:
            failed.append({"id": rid[:120], "state": "host-error", "detail": str(err)[:150]})
    if not done:
        raise HostError(failed[0]["state"], failed[0].get("detail") or failed[0]["id"])
    return {"archived": flag, "done": done, "failed": failed}


# --- pr_state ---------------------------------------------------------------------------------------------------------

def cache_path():
    return Path(str(review_store().state_folder())) / CACHE_FILE


def read_cache():
    data = review_store().read_json(cache_path(), {})
    return data if isinstance(data, dict) else {}


def is_fresh(entry):
    if not isinstance(entry, dict):
        return False
    return time.time() - float(entry.get("at") or 0) < CACHE_SECONDS


def write_cache(cache):
    kept = {k: v for k, v in cache.items() if is_fresh(v)}
    try:
        cache_path().parent.mkdir(parents=True, exist_ok=True)
        review_store().write_atomic(cache_path(), kept)
    except OSError:
        pass                                                 # a cache that cannot be written only costs another gh call


def gh_json(args):
    try:
        ran = subprocess.run(["gh"] + args, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=GH_SECONDS)
    except (OSError, subprocess.SubprocessError) as err:
        raise HostError("github", "cannot run gh: %s" % err)
    if ran.returncode != 0:
        lines = [line.strip() for line in ran.stderr.splitlines()]
        first = next(iter([line for line in lines if line]), "gh failed")
        raise HostError("github", first[:150])
    try:
        return json.loads(ran.stdout)
    except ValueError:
        raise HostError("github", "gh answered with something that is not JSON")


def read_pr(slug, number):
    """{state: open|merged|closed, head_sha} from `gh pr view`."""
    got = gh_json(["pr", "view", str(number), "-R", slug, "--json", "state,headRefOid"])
    if not isinstance(got, dict):
        got = {}
    state = STATES.get(str(got.get("state")).upper())
    head = str(got.get("headRefOid") or "")
    if state is None:
        raise HostError("github", "gh gave no state for %s#%s" % (slug, number))
    return {"state": state, "head_sha": head if SHA.fullmatch(head) else ""}


def finding_rows(report):
    """The slim row of every finding that has an id, with its drafted comment (the same rows get_review sends)."""
    from ops import reviews
    by_finding = {}
    for comment in report.get("comments") or []:
        if isinstance(comment, dict):
            by_finding[str(comment.get("finding"))] = comment
    rows = []
    for finding in report.get("findings") or []:
        if isinstance(finding, dict):
            if finding.get("id"):
                rows.append(reviews.slim(finding, by_finding.get(str(finding["id"]))))
    return rows


def has_place(row):
    if not row["path"]:
        return False
    return bool(row["line"])


def marked_with(row, key):
    mark = row.get("marker")
    if not mark:
        return False
    return mark["review"] == key


def submitted_by(row, viewer):
    if row.get("user") != viewer:
        return False
    return row.get("state") != "PENDING"


def read_comments(slug, number, key, report):
    """{total, added, submitted}: how many findings could be comments, how many of them sit in the reviewer's pending review,
    and whether the reviewer has already submitted a review on the pull request."""
    found = github_comments.read_pending(slug, number)
    rows = finding_rows(report)
    seen = {row["marker"]["finding"] for row in found["comments"] if marked_with(row, key)}
    sent = [r for r in github_comments.read_reviews(slug, number) if submitted_by(r, found["viewer"])]
    return {"total": len([r for r in rows if has_place(r)]), "added": len(seen & {r["id"] for r in rows}), "submitted": bool(sent)}


def from_cache(cache, key):
    entry = cache.get(key)
    return entry["value"] if is_fresh(entry) else None


def one_state(slug, number, rid, cache, fresh):
    """The answer for one review. gh is asked at most once a minute for the same pull request and the same review."""
    out = {"state": "unknown", "head_sha": "", "comments": None, "error": ""}
    try:
        pr_key = "pr:%s#%s" % (slug, number)
        pr = from_cache(cache, pr_key)
        if pr is None:
            pr = read_pr(slug, number)
            fresh[pr_key] = {"at": time.time(), "value": pr}
        out.update(pr)
        if pr["state"] != "open":
            return out
        key = "comments:%s#%s:%s:%s" % (slug, number, rid, pr["head_sha"])
        comments = from_cache(cache, key)
        if comments is None:
            report = read_report(review_path(rid))
            comments = read_comments(slug, number, str(report.get("review_key") or rid), report)
            fresh[key] = {"at": time.time(), "value": comments}
        out["comments"] = comments
    except HostError as err:
        out["error"] = (err.detail or err.state)[:150]
    except Exception as err:                                  # not signed in, offline, a pending read that failed
        out["error"] = str(err)[:150]
    return out


def pr_state(msg):
    """Per review id: the pull request's state and head now, and whether the review's comments are on GitHub. Reads GitHub."""
    allowed(msg, "pr_state")
    ids = id_list(msg)[:STATE_BATCH]
    rows = {r["id"]: r for r in review_store().list_reviews(None, None, reviews_dir())}
    cache = read_cache()
    fresh = {}
    work, states = [], {}
    for rid in ids:
        row = row_of(rows[rid]) if rid in rows else None
        if row is None:
            states[rid] = {"state": "unknown", "head_sha": "", "comments": None, "error": "The review is gone."}
            continue
        work.append((rid, "%s/%s" % (row["owner"], row["repo"]), row["pr"]))
    if work:
        with ThreadPoolExecutor(max_workers=6) as pool:
            answers = pool.map(lambda w: one_state(w[1], w[2], w[0], cache, fresh), work)
            for (rid, _slug, _number), answer in zip(work, answers):
                states[rid] = answer
    if fresh:
        cache.update(fresh)
        write_cache(cache)
    return {"states": states}


OPS = {"all_reviews": all_reviews, "archive": archive, "pr_state": pr_state}
