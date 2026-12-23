"""Replies to review threads: reply_send, reply_drafts, reply_draft_save.

reply_send is the only request of the extension that writes something others can see. It reads GitHub first. A pending
review of the viewer's stops it. It never sends a second time by itself: each request id has a record in
~/.local/state/ai-pr-review/replies, written before the POST. A later press with that id only looks at the thread.

Drafts are the `draft` of an entry in the comment file threads.py uses: {"text", "at"}. Saving one posts nothing.
"""
import hashlib
import json
import re
import time

from ops import HostError, github_comments as gc
from ops import start, store, threads

CALLERS = {name: ("github", "extension") for name in ("reply_send", "reply_drafts", "reply_draft_save")}
TEXT_MAX = 65000
REQUEST_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
KEEP_SECONDS = 7 * 24 * 3600
ROWS = (".[] | {id: .id, node_id: .node_id, in_reply_to_id: .in_reply_to_id, body: .body, user: .user.login, "
        "review: .pull_request_review_id, url: .html_url}")
REFUSED = re.compile(r"HTTP 4\d\d")
UNKNOWN = ("GitHub did not answer, and the reply is not in the thread. It may still arrive. "
           "Look at the thread before pressing Reply again.")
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


def sent(reply, root, where, reused=False, message=""):
    return {"sent": True, "reply_id": reply.get("id"), "node_id": reply.get("node_id") or "", "url": reply.get("url") or "",
            "thread": root, "where": where, "reused": reused, "message": message}


def records_folder():
    return store.state_folder() / "replies"


def expire():
    for path in records_folder().glob("*.json"):
        try:
            if path.stat().st_mtime < time.time() - KEEP_SECONDS:
                path.unlink()
        except OSError:
            pass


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


def is_my_reply(row, viewer, text):
    if row.get("user") != viewer:
        return False
    if not row.get("in_reply_to_id"):
        return False
    return threads.words(gc.strip_marker(row.get("body"))) == threads.words(text)


def mine_with(thread, viewer, text, not_in=()):
    new = (r for r in thread if r.get("id") not in not_in)
    return next((r for r in new if is_my_reply(r, viewer, text)), None)


def is_my_pending(review, viewer):
    mine = review.get("user") == viewer
    return mine if review.get("state") == "PENDING" else False


def has_pending(slug, pr, viewer):
    return any(is_my_pending(r, viewer) for r in gc.read_reviews(slug, pr))


def moved_on(end, last, last_body):
    """True for a thread whose newest comment is not the one the person read."""
    if end.get("id") != last:
        return True
    if last_body is None:
        return False
    return threads.words(gc.strip_marker(end.get("body"))) != threads.words(gc.strip_marker(last_body))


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


def done(path, record, slug, pr, root, thread, reply, reused=False):
    kept = {k: reply.get(k) for k in ("id", "node_id", "url")}
    store.write_atomic(path, dict(record, state="sent", reply=kept))
    where = where_it_went(slug, pr, root, reply)
    if where == "thread":
        try:
            clear_drafts(slug, pr, [r.get("node_id") for r in thread])
        except OSError:
            pass
    return sent(reply, root, where, reused, WHERE_WORDS[where])


def post(slug, pr, root, text):
    raw = gc.gh(["api", "-X", "POST", "repos/%s/pulls/%d/comments/%d/replies" % (slug, pr, root), "--input", "-"],
                json.dumps({"body": text}))
    answer = json.loads(raw)
    return {"id": answer["id"], "node_id": answer.get("node_id"), "url": answer.get("html_url")}


def request_of(msg):
    text, comment, last = clean_text(msg.get("text")), positive(msg.get("comment_id")), positive(msg.get("last_id"))
    request, last_body = msg.get("request_id"), msg.get("last_body")
    if not text:
        raise HostError("bad-message", "text of up to %d characters is needed" % TEXT_MAX)
    named = bool(REQUEST_ID.fullmatch(request)) if isinstance(request, str) else False
    complete = all((comment, last, named))
    if not complete:
        raise HostError("bad-message", "comment_id, last_id and request_id are needed")
    if not isinstance(last_body, (str, type(None))):
        raise HostError("bad-message", "last_body must be text")
    return text, comment, last, request, last_body


def reply_send(msg):
    allowed(msg, "reply_send")
    owner, repo, pr, _ = start.target(msg)
    slug = "%s/%s" % (owner, repo)
    text, comment, last, request, last_body = request_of(msg)
    digest = hashlib.sha256(json.dumps([slug.lower(), pr, comment, text]).encode("utf-8")).hexdigest()
    folder = records_folder()
    with store.locked(folder):
        expire()
        path = folder / (request + ".json")
        record, state = None, ""
        if path.exists():
            record = store.read_json(path)
            same = record.get("digest") == digest if isinstance(record, dict) else False
            if not same:
                return refused("used-id", "This press was already used for another reply. Reload the page and try again.")
            state = record.get("state")
        if state == "sent":
            return sent(record.get("reply") or {}, record.get("root"), "thread", True)
        try:
            viewer = gc.read_viewer()
            root, thread = thread_of(slug, pr, comment)
            if state == "sending":
                found = mine_with(thread, viewer, text, record.get("before", []))
                if found:
                    return done(path, record, slug, pr, root, thread, found, True)
                return refused("unknown", UNKNOWN)
            if root is None:
                return refused("not-found", "That comment is not on this pull request. Nothing was sent.")
            end = thread[-1]
            if is_my_reply(end, viewer, text):
                store.write_atomic(path, {"digest": digest, "state": "sent", "root": root,
                                          "reply": {k: end.get(k) for k in ("id", "node_id", "url")}})
                return sent(end, root, "thread", True, "This reply is already in the thread.")
            if moved_on(end, last, last_body):
                return refused("changed", "The thread changed since you read it. Nothing was sent. Read it again, then press Reply.")
            if has_pending(slug, pr, viewer):
                return refused("pending-review", "You have a pending review, so nothing was sent. Submit or discard it, then press Reply.")
        except gc.GitHubError as err:
            return refused("github", "GitHub could not be read, so nothing was sent. (%s)" % str(err)[:120])
        before = [r.get("id") for r in thread]
        record = {"digest": digest, "state": "sending", "root": root, "before": before}
        store.write_atomic(path, record)
        try:
            reply = post(slug, pr, root, text)
        except (gc.GitHubError, ValueError, KeyError, TypeError) as err:
            try:
                thread = thread_of(slug, pr, root)[1]
                found = mine_with(thread, viewer, text, before)
            except gc.GitHubError:
                found = None
            if found:
                return done(path, record, slug, pr, root, thread, found)
            rejected = bool(REFUSED.search(str(err))) if isinstance(err, gc.GitHubError) else False
            if rejected:
                path.unlink()
                return refused("rejected", "GitHub refused the reply, so nothing was sent. (%s)" % str(err)[:120])
            return refused("unknown", UNKNOWN)
        return done(path, record, slug, pr, root, thread, reply)


def save_draft(slug, pr, node, text):
    """Writes the draft of one comment; an empty text removes it."""
    path = threads.file_of(slug, pr)
    with store.locked(path.parent):
        entries = store.read_comments(path)
        entry = dict(entries.get(node) or {})
        if text:
            entry["draft"] = {"text": text, "at": store.now()}
        else:
            entry.pop("draft", None)
        if set(entry) - {"updated_at", "gone_at"}:
            entry["updated_at"] = store.now()
            entries[node] = entry
        else:
            entries.pop(node, None)
        store.write_atomic(path, {"schema": 1, "comments": entries})


def clear_drafts(slug, pr, nodes):
    have = drafts_of(slug, pr)
    for node in nodes:
        if node in have:
            save_draft(slug, pr, node, "")


def draft_in(entry):
    draft = entry.get("draft") if isinstance(entry, dict) else None
    return draft if isinstance(draft, dict) else None


def drafts_of(slug, pr):
    path = threads.file_of(slug, pr)
    if not path.exists():
        return {}
    with store.locked(path.parent):
        entries = store.read_comments(path)
    return {k: draft_in(v) for k, v in entries.items() if draft_in(v)}


def reply_drafts(msg):
    allowed(msg, "reply_drafts")
    owner, repo, pr, _ = start.target(msg)
    drafts, used = {}, 0
    for node, draft in drafts_of("%s/%s" % (owner, repo), pr).items():
        used += len(json.dumps(draft))
        if used > threads.BODIES_MAX_BYTES:
            break
        drafts[node] = draft
    return {"drafts": drafts}


def reply_draft_save(msg):
    allowed(msg, "reply_draft_save")
    owner, repo, pr, _ = start.target(msg)
    node, text = threads.node_of(msg), clean_text(msg.get("text"))
    if text is None:
        raise HostError("bad-message", "text must be up to %d characters" % TEXT_MAX)
    save_draft("%s/%s" % (owner, repo), pr, node, text)
    return {"node_id": node, "saved": bool(text)}


OPS = {"reply_send": reply_send, "reply_drafts": reply_drafts, "reply_draft_save": reply_draft_save}
