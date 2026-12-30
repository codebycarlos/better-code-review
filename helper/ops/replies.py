"""Replies to review threads: reply_send.

reply_send is the only request of the extension that writes something others can see. It reads GitHub first. A pending
review of the viewer's stops it. It never sends a second time by itself.
"""
import json

from ops import HostError, github_comments as gc
from ops import pull

CALLERS = {"reply_send": ("github", "extension")}
TEXT_MAX = 65000
ROWS = (".[] | {id: .id, node_id: .node_id, in_reply_to_id: .in_reply_to_id, body: .body, user: .user.login, "
        "review: .pull_request_review_id, url: .html_url}")
WHERE_WORDS = {
    "thread": "",
    "pending": "The reply went into your pending review, so others cannot see it until you submit.",
    "elsewhere": "The reply did not land in this thread. Look at the pull request.",
    "unchecked": "The reply was sent. GitHub could not be read to check where it went.",
}


def allowed(msg, op):
    caller = msg.get("caller") if isinstance(msg, dict) else None
    if caller not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def positive(value):
    whole = type(value) is int
    in_range = whole and 0 < value < 10**15
    return value if in_range else None


def clean_text(value):
    """The words as they will be sent or saved, or None."""
    if not isinstance(value, str):
        return None
    text = gc.strip_marker(value.replace("\r\n", "\n")).strip()
    try:
        text.encode("utf-8")
    except UnicodeError:
        return None
    unfit = len(text) > TEXT_MAX
    unfit = unfit or "\0" in text
    return None if unfit else text


def refused(reason, message):
    return {"sent": False, "reason": reason, "message": message}


def sent(reply, root, where, message=""):
    return {"sent": True, "reply_id": reply.get("id"), "node_id": reply.get("node_id") or "", "url": reply.get("url") or "",
            "thread": root, "where": where, "message": message}


def in_thread(row, root):
    return root in (row.get("id"), row.get("in_reply_to_id"))


def thread_of(slug, pr, comment):
    """(root id, the thread's comments in order), or (None, []) for a comment that is not one of this pull request's."""
    rows = gc.rows("repos/%s/pulls/%d/comments" % (slug, pr), ROWS)
    found = next((r for r in rows if r.get("id") == comment), None)
    if not found:
        return None, []
    root = found.get("in_reply_to_id") or found["id"]
    return root, sorted((r for r in rows if in_thread(r, root)), key=lambda r: r["id"])


def is_my_pending(review, viewer):
    mine = review.get("user") == viewer
    return mine if review.get("state") == "PENDING" else False


def has_pending(slug, pr, viewer):
    return any(is_my_pending(r, viewer) for r in gc.read_reviews(slug, pr))


def where_it_went(slug, pr, root, reply):
    """thread, pending, elsewhere or unchecked."""
    try:
        now_root, thread = thread_of(slug, pr, reply.get("id"))
        row = next((r for r in thread if r.get("id") == reply.get("id")), None)
        if row is None:
            return "unchecked"
        if now_root != root:
            return "elsewhere"
        pending = {r.get("id") for r in gc.read_reviews(slug, pr) if r.get("state") == "PENDING"}
        return "pending" if row.get("review") in pending else "thread"
    except gc.GitHubError:
        return "unchecked"


def post(slug, pr, root, text):
    raw = gc.gh(["api", "-X", "POST", "repos/%s/pulls/%d/comments/%d/replies" % (slug, pr, root), "--input", "-"],
                json.dumps({"body": text}))
    answer = json.loads(raw)
    return {"id": answer["id"], "node_id": answer.get("node_id"), "url": answer.get("html_url")}


def reply_send(msg):
    allowed(msg, "reply_send")
    owner, repo, pr = pull.target(msg)
    slug = "%s/%s" % (owner, repo)
    text, comment = clean_text(msg.get("text")), positive(msg.get("comment_id"))
    if not text:
        raise HostError("bad-message", "text of up to %d characters is needed" % TEXT_MAX)
    if not comment:
        raise HostError("bad-message", "comment_id is needed")
    try:
        viewer = gc.read_viewer()
        root, thread = thread_of(slug, pr, comment)
        if root is None:
            return refused("not-found", "That comment is not on this pull request. Nothing was sent.")
        if has_pending(slug, pr, viewer):
            return refused("pending-review", "You have a pending review, so nothing was sent. Submit or discard it, then press Reply.")
    except gc.GitHubError as err:
        return refused("github", "GitHub could not be read, so nothing was sent. (%s)" % str(err)[:120])
    try:
        reply = post(slug, pr, root, text)
    except (gc.GitHubError, ValueError, KeyError, TypeError) as err:
        return refused("github", "GitHub did not confirm the reply. Look at the thread before you send it again. (%s)" % str(err)[:120])
    where = where_it_went(slug, pr, root, reply)
    out = sent(reply, root, where, WHERE_WORDS[where])
    if where == "thread":   # the extension drops the drafts it holds for these
        out["thread_nodes"] = [r["node_id"] for r in thread if r.get("node_id")]
    return out


OPS = {"reply_send": reply_send}
