"""Every comment of a pull request, what the author noted about each, Update comment and Delete all AI comments.

comment_update writes the words of one of your own PENDING comments, only while GitHub still holds the text the author
saw, and keeps its mark.

pr_comments reads the threads and the comments with no line with one GraphQL query, a page at a time, and adds what the
comment file holds. comment_save keeps a status or a private note in that file; neither writes to GitHub. delete_ai is the one
request here that does: it deletes the viewer's own PENDING comments that hold the hidden mark and whose words are still the
words the review saved. It never submits.

The comment file is {"schema": 1, "comments": {"<GitHub node id>": {status, note, suggestion, draft, ai, body_hash, updated_at}}}.
`suggestion` is the id of the Improve job whose answer still waits under the comment.
An entry whose comment has gone from GitHub is not shown and is deleted 30 days later.
"""
import json
import time

from ops import SHA, HostError, github_comments as gc
from ops import comments as pending_ops
from ops import start, store

CALLERS = {"pr_comments": ("github", "extension"), "comment_save": ("github", "extension"), "delete_ai": ("github", "extension"),
           "comment_update": ("github", "extension")}
STATUSES = ("improve", "ready", "addressed")
AI_ANSWERS = ("addressed", "partly", "not_addressed", "unsure")
WHY_MAX = 300
NOTE_MAX = 4000
NODE_MAX = 120
BODY_MAX = 65536
HUNK_MAX = 6000
SUBMITTED_SAME_MOMENT = "Your review was submitted at the same moment, so this edit is public."
GONE_SECONDS = 30 * 24 * 3600
PAGES_MAX = 30
BODIES_MAX_BYTES = 600_000

COMMENT = "id databaseId body diffHunk author{login} pullRequestReview{state}"
THREADS = """query($owner:String!,$repo:String!,$pr:Int!,$after:String){viewer{login} repository(owner:$owner,name:$repo){pullRequest(number:$pr){
state author{login} reviewThreads(first:50,after:$after){pageInfo{hasNextPage endCursor} nodes{id isResolved isOutdated path line originalLine diffSide subjectType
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
    mark = gc.parse_marker(body) if author == viewer else None
    out = {"id": node.get("databaseId"), "node_id": node.get("id") or "", "author": author, "mine": author == viewer,
           "pending": (node.get("pullRequestReview") or {}).get("state") == "PENDING",
           "body": gc.strip_marker(body), "ai": author == viewer and bool(gc.MARK.search(body))}
    if node.get("diffHunk"):
        out["hunk"] = node["diffHunk"][-HUNK_MAX:]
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
                     "line": None if whole else (thread.get("line") or thread.get("originalLine")), "old": thread.get("diffSide") == "LEFT", "outdated": bool(thread.get("isOutdated"))}
            out.extend(row(node, viewer, extra) for node in (thread.get("comments") or {}).get("nodes") or [])
    for _, _, nodes in pages(ISSUE, slug, pr, "comments"):
        out.extend(row(node, viewer, {"thread": "", "resolved": False, "path": "", "line": None, "old": False, "outdated": False}) for node in nodes)
    return {"viewer": viewer, "author": author, "state": state, "comments": out}


def fit(rows):
    """Bodies are left out once the reply would grow past what Chrome accepts; no row is dropped."""
    used = 0
    for one in rows:
        used += len(one.get("body", "").encode("utf-8", "surrogatepass"))
        if used > BODIES_MAX_BYTES:
            one.pop("body", None)
        used += len(one.get("hunk", "").encode("utf-8", "surrogatepass"))
        if used > BODIES_MAX_BYTES:
            one.pop("hunk", None)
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
    names = ("status", "note", "suggestion", "ai")
    return {k: {n: v[n] for n in names if v.get(n)} for k, v in entries.items() if any(v.get(n) for n in names)}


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
    """Keeps a status (null clears it), a note (empty removes it) or the waiting suggestion (null clears it) for one comment."""
    allowed(msg, "comment_save")
    slug, pr = pending_ops.target(msg)
    node = node_of(msg)
    status, note, suggestion = msg.get("status"), msg.get("note"), msg.get("suggestion")
    if "status" in msg and status is not None and status not in STATUSES:
        raise HostError("bad-message", "status must be improve, ready, addressed or null")
    if "note" in msg and (not isinstance(note, str) or len(note) > NOTE_MAX):
        raise HostError("bad-message", "note must be text of up to %d characters" % NOTE_MAX)
    if suggestion is not None and (not isinstance(suggestion, str) or len(suggestion) > NODE_MAX or not gc.SAFE.fullmatch(suggestion)):
        raise HostError("bad-message", "suggestion must be a job id or null")
    ai = msg.get("ai")
    if ai is not None and not (isinstance(ai, dict) and ai.get("answer") in AI_ANSWERS and isinstance(ai.get("why"), str)
                               and len(ai["why"]) <= WHY_MAX and isinstance(ai.get("sha"), str) and SHA.fullmatch(ai["sha"])):
        raise HostError("bad-message", "ai must hold answer, why and sha")
    if not {"status", "note", "suggestion", "ai"} & set(msg):
        raise HostError("bad-message", "status, note, suggestion or ai is needed")
    path = file_of(slug, pr)
    with store.locked(path.parent):
        entries = store.read_comments(path)
        entry = dict(entries.get(node) or {})
        for name, value in (("status", status), ("note", note), ("suggestion", suggestion),
                            ("ai", {k: ai[k] for k in ("answer", "why", "sha")} if ai else None)):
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
    out = {"node_id": node, "status": entry.get("status") or None, "note": entry.get("note") or ""}
    if entry.get("suggestion"):
        out["suggestion"] = entry["suggestion"]
    if entry.get("ai"):
        out["ai"] = entry["ai"]
    return out


def words(text):
    return "\n".join(line.rstrip() for line in str(text or "").replace("\r\n", "\n").split("\n")).strip()


def on_github(node_id, slug, pr):
    """(state, body) of one comment on a fresh read: ok, gone, elsewhere (another pull request), not-yours or submitted."""
    try:
        data = gc.graphql(gc.ONE, id=node_id).get("data") or {}
    except gc.GitHubError as err:
        if "Could not resolve to a node" in str(err):
            return "gone", ""
        raise
    node = data.get("node") or {}
    if not node:
        return "gone", ""
    if (node.get("author") or {}).get("login") != (data.get("viewer") or {}).get("login"):
        return "not-yours", ""
    where = node.get("pullRequest") or {}
    if where.get("number") != pr or str((where.get("repository") or {}).get("nameWithOwner")).lower() != slug.lower():
        return "elsewhere", ""
    if (node.get("pullRequestReview") or {}).get("state") != "PENDING":
        return "submitted", node.get("body") or ""
    return "ok", node.get("body") or ""


REFUSED = {"gone": "This comment is no longer on GitHub. Your text is kept.",
           "not-yours": "Only your own pending comments can be changed.",
           "submitted": "Your review was submitted. Nothing was written.",
           "elsewhere": "This comment is on another pull request. Nothing was written.",
           "changed": "Your comment changed after this suggestion. Nothing was written."}


def refused(reason, message=None):
    return {"updated": False, "reason": reason, "message": message or REFUSED[reason]}


def comment_update(msg):
    """Puts `text` in place of one pending comment of yours, when GitHub still holds `seen`, and marks it Ready."""
    allowed(msg, "comment_update")
    slug, pr = pending_ops.target(msg)
    node = node_of(msg)
    text, seen = msg.get("text"), msg.get("seen")
    if not isinstance(text, str) or not words(gc.strip_marker(text)) or len(text) > BODY_MAX or "\0" in text or not isinstance(seen, str):
        raise HostError("bad-message", "text and seen are needed")
    text = gc.strip_marker(text)
    with store.locked(file_of(slug, pr).parent):   # a second press waits here, then finds its words already there
        try:
            state, body = on_github(node, slug, pr)
            if state != "ok":
                return refused(state)
            if words(gc.strip_marker(body)) != words(text):
                if words(gc.strip_marker(body)) != words(seen):
                    return refused("changed")
                try:
                    if not gc.edit_comment(node, text, lambda now: words(now) in (words(seen), words(text))):
                        return refused("changed")
                except gc.GitHubError as err:
                    state = on_github(node, slug, pr)[0]
                    if state != "ok":
                        return refused(state)
                    if "newer version" in str(err):
                        return refused("newer", str(err))
                    raise
        except gc.GitHubError as err:
            raise HostError("github", "GitHub could not be reached. Your text is kept. (%s)" % str(err)[:120])
    out = {"updated": True, "node_id": node, "body": text, "status": "ready"}
    try:
        state, body = on_github(node, slug, pr)
        if state == "submitted":
            out["message"] = SUBMITTED_SAME_MOMENT
        if body:
            out["body"] = gc.strip_marker(body)
    except gc.GitHubError:
        out["message"] = "GitHub could not be read to check the edit. Reload the page."
    comment_save({"caller": msg["caller"], "owner": msg.get("owner"), "repo": msg.get("repo"), "pr": msg.get("pr"), "node_id": node,
                  "status": "ready", "suggestion": None})
    return out


def saved_bodies(slug, pr, review):
    """{finding id: the words its comment was added with} from the saved reviews of this pull request with that id."""
    out = {}
    for row in store.list_reviews(slug, pr):
        if row["key"] != review:
            continue
        try:
            found = store.load(store.reviews_folder() / (row["id"] + ".json"))
        except store.ReviewError:
            continue
        for f in found.get("findings") or []:
            out.setdefault(f["id"], set()).add(words(f.get("body")))
    return out


def unedited(body, saved):
    """Whether the words on GitHub are still words a review saved for the finding."""
    return bool(words(body)) and words(body) in saved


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
        review = mark["review"]
        if review not in cache:
            cache[review] = saved_bodies(slug, pr, review)
        saved = cache[review].get(mark["finding"], set())
        if unedited(one["body"], saved):
            ours.append((str(one.get("node_id") or ""), saved))
        else:
            kept += 1
    if ids is None:
        return {"ids": [node for node, _ in ours], "kept": kept}
    deleted, failed = 0, []
    for node, saved in ours:
        if node not in ids:
            continue
        try:
            # delete_comment reads once more: an edit made since the list was read keeps the comment
            if gc.delete_comment(node, lambda body: unedited(body, saved)):
                deleted += 1
            else:
                kept += 1
        except Exception:
            failed.append(node)
    return {"deleted": deleted, "failed": failed, "kept": kept}


OPS = {"pr_comments": pr_comments, "comment_save": comment_save, "delete_ai": delete_ai, "comment_update": comment_update}
