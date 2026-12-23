"""Every comment of a pull request, what the author noted about each, and Delete all AI comments.

pr_comments reads the threads and the comments with no line with one GraphQL query, a page at a time, and adds what the
comment file holds. comment_save keeps a status or a private note in that file; neither writes to GitHub. delete_ai is the one
request here that does: it deletes the viewer's own PENDING comments that hold the hidden mark and whose words are still the
words the review saved. It never submits.

The comment file is {"schema": 1, "comments": {"<GitHub node id>": {status, note, suggestion, draft, ai, body_hash, updated_at}}}.
An entry whose comment has gone from GitHub is not shown and is deleted 30 days later.
"""
import json
import time

from ops import HostError, github_comments as gc
from ops import comments as pending_ops
from ops import start, store

CALLERS = {"pr_comments": ("github", "extension"), "comment_save": ("github", "extension"), "delete_ai": ("github", "extension")}
STATUSES = ("improve", "ready", "addressed")
NOTE_MAX = 4000
NODE_MAX = 120
GONE_SECONDS = 30 * 24 * 3600
PAGES_MAX = 30
BODIES_MAX_BYTES = 600_000

COMMENT = "id databaseId body author{login} pullRequestReview{state}"
THREADS = """query($owner:String!,$repo:String!,$pr:Int!,$after:String){viewer{login} repository(owner:$owner,name:$repo){pullRequest(number:$pr){
state author{login} reviewThreads(first:50,after:$after){pageInfo{hasNextPage endCursor} nodes{id isResolved path line originalLine diffSide subjectType
comments(first:100){nodes{%s}}}}}}}""" % COMMENT
ISSUE = """query($owner:String!,$repo:String!,$pr:Int!,$after:String){repository(owner:$owner,name:$repo){pullRequest(number:$pr){
comments(first:100,after:$after){pageInfo{hasNextPage endCursor} nodes{id databaseId body author{login}}}}}}"""


def allowed(msg, op):
    if not isinstance(msg, dict) or msg.get("caller") not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def file_of(slug, pr):
    owner, repo = slug.split("/")
    return store.data_folder() / "comments" / ("%s__%s__%s.json" % (owner, repo, pr))


def pages(query, slug, pr, field):
    """Each page of one connection of the pull request, with the whole reply's data."""
    owner, repo = slug.split("/")
    after = None
    for _ in range(PAGES_MAX):
        args = ["api", "graphql", "-f", "query=" + query, "-f", "owner=" + owner, "-f", "repo=" + repo, "-F", "pr=%d" % pr]
        if after:
            args += ["-f", "after=" + after]
        data = (json.loads(gc.gh(args) or "{}").get("data")) or {}
        pull = (data.get("repository") or {}).get("pullRequest")
        if not pull:
            raise gc.GitHubError("GitHub did not return this pull request.")
        yield data, pull, pull[field]["nodes"]
        info = pull[field]["pageInfo"]
        if not info.get("hasNextPage"):
            return
        after = info.get("endCursor")
    raise gc.GitHubError("This pull request has too many comments to read.")


def row(node, viewer, extra):
    body = node.get("body") or ""
    author = (node.get("author") or {}).get("login") or ""
    mark = gc.parse_marker(body)
    out = {"id": node.get("databaseId"), "node_id": node.get("id") or "", "author": author, "mine": author == viewer,
           "pending": (node.get("pullRequestReview") or {}).get("state") == "PENDING",
           "body": gc.strip_marker(body), "ai": bool(gc.MARK.search(body))}
    if mark:
        out.update(review=mark["review"], finding=mark["finding"])
    out.update(extra)
    return out


def read_all(slug, pr):
    """{viewer, author, state, comments}: every comment, in thread order and then those with no line."""
    viewer, author, state, out = "", "", "", []
    for data, pull, threads in pages(THREADS, slug, pr, "reviewThreads"):
        viewer = (data.get("viewer") or {}).get("login") or viewer
        author = (pull.get("author") or {}).get("login") or ""
        state = str(pull.get("state") or "").lower()
        for thread in threads:
            whole = thread.get("subjectType") == "FILE"
            extra = {"thread": thread.get("id") or "", "resolved": bool(thread.get("isResolved")), "path": thread.get("path") or "",
                     "line": None if whole else (thread.get("line") or thread.get("originalLine")), "old": thread.get("diffSide") == "LEFT"}
            out.extend(row(node, viewer, extra) for node in (thread.get("comments") or {}).get("nodes") or [])
    for _, _, nodes in pages(ISSUE, slug, pr, "comments"):
        out.extend(row(node, viewer, {"thread": "", "resolved": False, "path": "", "line": None, "old": False}) for node in nodes)
    return {"viewer": viewer, "author": author, "state": state, "comments": out}


def fit(rows):
    """Bodies are left out once the reply would grow past what Chrome accepts; no row is dropped."""
    used = 0
    for one in rows:
        used += len(one.get("body", "").encode("utf-8", "surrogatepass"))
        if used > BODIES_MAX_BYTES:
            one.pop("body", None)
    return rows


def entries_of(path, present=None):
    """The entries keyed by node id. With the ids now on GitHub, an entry that has gone is timed and, 30 days on, deleted."""
    if not path.parent.exists():
        return {}
    with store.locked(path.parent):
        entries = store.read_comments(path)
        if present is not None:
            changed, now = False, int(time.time())
            for key in [k for k in entries if not k.startswith("finding:") and isinstance(entries[k], dict)]:
                entry = entries[key]
                if key in present:
                    changed = entry.pop("gone_at", None) is not None or changed
                elif "gone_at" not in entry:
                    entry["gone_at"], changed = now, True
                elif now - entry["gone_at"] > GONE_SECONDS:
                    del entries[key]
                    changed = True
            if changed:
                store.write_atomic(path, {"schema": 1, "comments": entries})
    return {k: v for k, v in entries.items() if not k.startswith("finding:") and isinstance(v, dict) and (present is None or k in present)}


def shown(entries):
    return {k: {n: v[n] for n in ("status", "note") if v.get(n)} for k, v in entries.items() if v.get("status") or v.get("note")}


def pr_comments(msg):
    allowed(msg, "pr_comments")
    slug, pr = pending_ops.target(msg)
    path = file_of(slug, pr)
    try:
        found = read_all(slug, pr)
    except Exception as err:   # no gh, not signed in, offline: the page's own comments are used, and what was noted still shows
        return {"unavailable": ("%s: %s" % (type(err).__name__, err))[:200], "data": shown(entries_of(path)), "commands": start.commands()[0]}
    data = shown(entries_of(path, {c["node_id"] for c in found["comments"]}))
    fit(found["comments"])
    return dict(found, data=data, commands=start.commands()[0])


def node_of(msg):
    value = msg.get("node_id")
    if not isinstance(value, str) or not value or len(value) > NODE_MAX or not gc.SAFE.fullmatch(value.replace("=", "")) or value.startswith("finding:"):
        raise HostError("bad-message", "node_id must be the comment's GitHub id")
    return value


def comment_save(msg):
    """Keeps a status (null clears it), a note (empty removes it), or both, for one comment."""
    allowed(msg, "comment_save")
    slug, pr = pending_ops.target(msg)
    node = node_of(msg)
    status, note = msg.get("status"), msg.get("note")
    if "status" in msg and status is not None and status not in STATUSES:
        raise HostError("bad-message", "status must be improve, ready, addressed or null")
    if "note" in msg and (not isinstance(note, str) or len(note) > NOTE_MAX):
        raise HostError("bad-message", "note must be text of up to %d characters" % NOTE_MAX)
    if "status" not in msg and "note" not in msg:
        raise HostError("bad-message", "status or note is needed")
    path = file_of(slug, pr)
    with store.locked(path.parent):
        entries = store.read_comments(path)
        entry = dict(entries.get(node) or {})
        for name, value in (("status", status), ("note", note)):
            if name in msg:
                if value:
                    entry[name] = value
                else:
                    entry.pop(name, None)
        if set(entry) - {"updated_at", "gone_at"}:
            entry["updated_at"] = store.now()
            entries[node] = entry
        else:
            entries.pop(node, None)
        store.write_atomic(path, {"schema": 1, "comments": entries})
    return {"node_id": node, "status": entry.get("status") or None, "note": entry.get("note") or ""}


def words(text):
    return "\n".join(line.rstrip() for line in str(text or "").replace("\r\n", "\n").split("\n")).strip()


def saved_bodies(review):
    """{finding id: the words its comment was added with} of one saved review, {} when it cannot be read."""
    if not store.NAME.fullmatch(review):
        return {}
    try:
        found = store.load(store.reviews_folder() / (review + ".json"))
    except store.ReviewError:
        return {}
    return {f["id"]: words(f.get("body")) for f in found.get("findings") or []}


def unedited(body, review, finding, cache):
    """Whether the words on GitHub are still the words the review saved. A nitpick is added under a line that says so."""
    if review not in cache:
        cache[review] = saved_bodies(review)
    saved = cache[review].get(finding)
    return bool(saved) and words(body) in (saved, "Nitpick\n\n" + saved)


def delete_ai(msg):
    """With `ids` (node ids), deletes those of them that still qualify on a fresh read. Without, only counts."""
    allowed(msg, "delete_ai")
    slug, pr = pending_ops.target(msg)
    ids = msg.get("ids")
    if ids is not None and (not isinstance(ids, list) or not all(isinstance(i, str) for i in ids)):
        raise HostError("bad-message", "ids must be a list of comment ids")
    try:
        found = gc.read_pending(slug, pr)["comments"]
    except gc.GitHubError as err:
        raise HostError("github", "GitHub could not be read, so nothing was deleted. Try again. (%s)" % str(err)[:120])
    cache, ours, kept = {}, [], 0
    for one in found:
        mark = one.get("marker")
        if not mark:
            continue
        if unedited(one["body"], mark["review"], mark["finding"], cache):
            ours.append((str(one.get("node_id") or ""), mark))
        else:
            kept += 1
    if ids is None:
        return {"ids": [node for node, _ in ours], "kept": kept}
    deleted, failed = 0, []
    for node, mark in ours:
        if node not in ids:
            continue
        try:
            # read once more: an edit made since the list was read keeps the comment
            if not unedited(gc.strip_marker(gc.read_own(node)), mark["review"], mark["finding"], cache):
                kept += 1
                continue
            gc.delete_comment(node)
            deleted += 1
        except Exception:
            failed.append(node)
    return {"deleted": deleted, "failed": failed, "kept": kept}


OPS = {"pr_comments": pr_comments, "comment_save": comment_save, "delete_ai": delete_ai}
