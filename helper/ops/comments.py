"""The request that finds GitHub's id for each finding's pending comment: pending_comments.

A review's findings are saved with no GitHub ids. Once the author has saved them as a pending review, each comment holds a hidden
marker (github_comments.py) naming the review and the finding. This reads the viewer's pending comments with gh, matches
them by marker, and returns each comment's database id (what the page shows as r<id>) and node id, with its path, line and
body (without the marker), which the copy buttons build their text from. `total` counts every comment in the pending review,
marked or not, and is left out when gh could not be read. When the bodies would take the reply past BODIES_MAX_BYTES, the later
rows come without `body`; no row is dropped.

It is asked for only when the review's pull request is open on the page, never from list_reviews. An answer is kept 20 seconds;
a request with `fresh: true` reads GitHub again.

A pending comment whose marker names another review of the pull request comes back in `others`, with that review's key, so
the extension can load the review the comment came from.
"""
import json
import re
import time

from ops import HostError, github_comments, read_report, review_id_of, review_path
from ops.github_comments import SAFE

CALLERS = {"pending_comments": ("github", "extension")}

CACHE_SECONDS = 20
OTHERS_MAX = 400                                     # most comments of other reviews named in one reply
BODIES_MAX_BYTES = 600_000                           # Chrome refuses a reply over 1 MB
NAME = re.compile(r"^[A-Za-z0-9._-]{1,100}$")
_cache = {}


def now():
    return time.monotonic()


def review_key(path, report):
    """The key the markers hold: the report's review_key, else the file's name."""
    return str(report.get("review_key") or review_id_of(path))


def target(msg):
    owner, repo, pr = (str(msg.get(k, "")) for k in ("owner", "repo", "pr"))
    if not NAME.fullmatch(owner) or not NAME.fullmatch(repo) or not (pr.isascii() and pr.isdigit() and len(pr) <= 9):
        raise HostError("bad-message", "owner, repo and pr are needed")
    return "%s/%s" % (owner, repo), int(pr)


def read_comments(slug, pr, fresh=False):
    """The viewer's pending comments, from gh. Cached for CACHE_SECONDS per pull request unless fresh. Raises what github_comments.read_pending raises."""
    hit = _cache.get((slug, pr))
    if not fresh and hit and now() - hit[0] < CACHE_SECONDS:
        return hit[1]
    comments = github_comments.read_pending(slug, pr)["comments"]
    _cache[(slug, pr)] = (now(), comments)
    return comments


def size(value):
    return len(json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode("utf-8", "surrogatepass"))


def add_bodies(reply, bodies):
    """bodies holds (row, body) in reply order. Each body joins its row until one would take the reply past BODIES_MAX_BYTES."""
    used = size(reply)
    for row, body in bodies:
        used += size({"body": body})
        if used > BODIES_MAX_BYTES:
            return
        row["body"] = body


def key_named(review_id):
    """The key a review's comments are marked with. A review the connected AI keeps has no file here: its id is its key."""
    try:
        path = review_path(review_id)
        return review_key(path, read_report(path))
    except HostError:
        if isinstance(review_id, str) and ":" in review_id and SAFE.fullmatch(review_id):
            return review_id
        raise


def pending_comments(msg):
    if not isinstance(msg, dict) or msg.get("caller") not in CALLERS["pending_comments"]:
        raise HostError("not-allowed", "pending_comments is not open to this caller.")
    slug, pr = target(msg)
    key = key_named(msg.get("review_id"))
    try:
        found = read_comments(slug, pr, msg.get("fresh") is True)
    except Exception as err:   # no gh, not signed in, offline: the extension falls back to matching by file, line and text
        return {"key": key, "comments": [], "unavailable": ("%s: %s" % (type(err).__name__, err))[:200]}
    out, others, seen, bodies, other_bodies = [], [], set(), [], []
    for row in found:
        mark = row.get("marker")
        if not mark or (mark["review"], mark["finding"]) in seen or not isinstance(row.get("id"), int):
            continue
        seen.add((mark["review"], mark["finding"]))
        one = {"finding": mark["finding"], "comment_id": row["id"], "comment_node_id": str(row.get("node_id") or ""),
               "path": row.get("path") or "", "line": row.get("line")}
        if mark["review"] == key:
            out.append(one)
            bodies.append((one, row.get("body") or ""))
        elif len(others) < OTHERS_MAX:
            others.append(dict(one, review=mark["review"]))
            other_bodies.append((others[-1], row.get("body") or ""))
    reply = {"key": key, "comments": out, "total": len(found)}
    if others:
        reply["others"] = others
    add_bodies(reply, bodies + other_bodies)
    return reply


OPS = {"pending_comments": pending_comments}
