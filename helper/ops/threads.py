"""Every comment of a pull request, Update comment and Delete all AI comments.

comment_update writes the words of one of your own PENDING comments, only while GitHub still holds the text the author
saw, and keeps its mark.

pr_comments reads the threads and the comments with no line with one GraphQL query, a page at a time. delete_ai deletes the
viewer's own PENDING comments that hold the hidden mark and whose words are still the words the review saved. It never
submits. Statuses, private notes and drafts are the extension's own, in chrome.storage.
"""
import json

from ops import HostError, ai_jobs, github_comments as gc
from ops import comments as pending_ops
from ops import start, store

CALLERS = {"pr_comments": ("github", "extension"), "delete_ai": ("github", "extension"),
           "comment_update": ("github", "extension")}
NODE_MAX = 120
BODY_MAX = 65536
HUNK_MAX = 6000
SUBMITTED_SAME_MOMENT = "Your review was submitted at the same moment, so this edit is public."
PAGES_MAX = 30
BODIES_MAX_BYTES = 600_000

COMMENT = "id databaseId createdAt body diffHunk author{login} viewerDidAuthor pullRequestReview{state}"
# the end of a thread longer than one page of its comments, to know who spoke last
TAIL = "id databaseId author{login} viewerDidAuthor pullRequestReview{state}"
THREADS = """query($owner:String!,$repo:String!,$pr:Int!,$after:String){viewer{login} repository(owner:$owner,name:$repo){pullRequest(number:$pr){
state author{login} viewerDidAuthor reviewThreads(first:50,after:$after){pageInfo{hasNextPage endCursor} nodes{id isResolved isOutdated path line originalLine diffSide subjectType
comments(first:100){nodes{%s}} tail:comments(last:20){nodes{%s}}}}}}}""" % (COMMENT, TAIL)
ISSUE = """query($owner:String!,$repo:String!,$pr:Int!,$after:String){repository(owner:$owner,name:$repo){pullRequest(number:$pr){
comments(first:100,after:$after){pageInfo{hasNextPage endCursor} nodes{id databaseId createdAt body author{login} viewerDidAuthor}}}}}"""


def allowed(msg, op):
    if not isinstance(msg, dict) or msg.get("caller") not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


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
    raise gc.GitHubError("This pull request is too big to read.")


def is_mine(node, viewer):
    """GitHub's own answer, or the names when it gives none. Two missing names are not the same person."""
    did = node.get("viewerDidAuthor")
    login = (node.get("author") or {}).get("login") or ""
    return did if isinstance(did, bool) else bool(login) and login == viewer


def is_pending(node):
    return (node.get("pullRequestReview") or {}).get("state") == "PENDING"


def thread_row(thread, viewer):
    """Who started one conversation and who spoke last. Pending comments are left out: nobody else can see them."""
    nodes = list((thread.get("comments") or {}).get("nodes") or [])
    seen = {node.get("id") for node in nodes}
    nodes += [node for node in (thread.get("tail") or {}).get("nodes") or [] if node.get("id") not in seen]
    sent = [node for node in nodes if not is_pending(node)]
    others = [node for node in sent if not is_mine(node, viewer)]
    last = sent[-1] if sent else {}
    return {"id": thread.get("id") or "", "resolved": bool(thread.get("isResolved")), "outdated": bool(thread.get("isOutdated")),
            "pending": not sent, "started_mine": bool(nodes) and is_mine(nodes[0], viewer),
            "authors": list(dict.fromkeys((node.get("author") or {}).get("login") or "" for node in sent)),
            "last_id": last.get("databaseId"), "last_mine": bool(last) and is_mine(last, viewer),
            "last_other_id": others[-1].get("databaseId") if others else None}


def row(node, viewer, extra):
    body = node.get("body") or ""
    author = (node.get("author") or {}).get("login") or ""
    mine = is_mine(node, viewer)
    mark = gc.parse_marker(body) if mine else None
    out = {"id": node.get("databaseId"), "node_id": node.get("id") or "", "author": author, "mine": mine,
           "pending": is_pending(node), "created_at": node.get("createdAt") or "",
           "body": gc.strip_marker(body), "ai": mine and bool(gc.MARK.search(body))}
    if node.get("diffHunk"):
        out["hunk"] = node["diffHunk"][-HUNK_MAX:]
    if mark:
        out.update(review=mark["review"], finding=mark["finding"])
    out.update(extra)
    return out


def read_all(slug, pr):
    """{viewer, author, own, state, comments, threads}: every comment, in thread order and then those with no line, and one
    row for each thread."""
    viewer, author, own, state, out, rows = "", "", False, "", [], []
    for data, pull, threads in pages(THREADS, slug, pr, "reviewThreads"):
        viewer = (data.get("viewer") or {}).get("login") or viewer
        author = (pull.get("author") or {}).get("login") or ""
        own = is_mine(pull, viewer)
        state = str(pull.get("state") or "").lower()
        for thread in threads:
            rows.append(thread_row(thread, viewer))
            whole = thread.get("subjectType") == "FILE"
            extra = {"thread": thread.get("id") or "", "resolved": bool(thread.get("isResolved")), "path": thread.get("path") or "",
                     "line": None if whole else (thread.get("line") or thread.get("originalLine")), "earlier": not whole and not thread.get("line") and bool(thread.get("originalLine")), "old": thread.get("diffSide") == "LEFT", "outdated": bool(thread.get("isOutdated"))}
            out.extend(row(node, viewer, extra) for node in (thread.get("comments") or {}).get("nodes") or [])
    for _, _, nodes in pages(ISSUE, slug, pr, "comments"):
        out.extend(row(node, viewer, {"thread": "", "resolved": False, "path": "", "line": None, "old": False, "outdated": False}) for node in nodes)
    return {"viewer": viewer, "author": author, "own": own, "state": state, "comments": out, "threads": rows}


def fit(rows):
    """Leaves out what would take the reply past what Chrome accepts; no row is dropped. Bodies come first and hunks
    get what is left. A row whose body was left out says so with `body_cut`. Returns how many there are."""
    used, cut = 0, 0
    for one in rows:
        size = len(one.get("body", "").encode("utf-8", "surrogatepass"))
        if used + size > BODIES_MAX_BYTES:
            one.pop("body", None)
            one["body_cut"] = True
            cut += 1
        else:
            used += size
    for one in rows:
        size = len(one.get("hunk", "").encode("utf-8", "surrogatepass"))
        if used + size > BODIES_MAX_BYTES:
            one.pop("hunk", None)
        else:
            used += size
    return cut


def pr_comments(msg):
    allowed(msg, "pr_comments")
    slug, pr = pending_ops.target(msg)
    try:
        found = read_all(slug, pr)
    except Exception as err:   # no gh, not signed in, offline: the page's own comments are used
        return {"unavailable": ("%s: %s" % (type(err).__name__, err))[:200], "commands": ai_jobs.command()[0]}
    cut = fit(found["comments"])
    if cut:
        found["truncated"] = cut
    return dict(found, commands=ai_jobs.command()[0])


def node_of(msg):
    value = msg.get("node_id")
    if not isinstance(value, str) or not value or len(value) > NODE_MAX or not gc.SAFE.fullmatch(value.replace("=", "")):
        raise HostError("bad-message", "node_id must be the comment's GitHub id")
    return value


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
    """Puts `text` in place of one pending comment of yours, when GitHub still holds `seen`, and calls it Ready."""
    allowed(msg, "comment_update")
    slug, pr = pending_ops.target(msg)
    node = node_of(msg)
    text, seen = msg.get("text"), msg.get("seen")
    if not isinstance(text, str) or not words(gc.strip_marker(text)) or len(text) > BODY_MAX or "\0" in text or not isinstance(seen, str):
        raise HostError("bad-message", "text and seen are needed")
    text = gc.strip_marker(text)
    with store.locked(store.state_folder() / "comment-update"):   # a second press waits here, then finds its words already there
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
    # the words of the reviews the connected AI keeps, which the helper has no file of
    given = msg.get("saved") if isinstance(msg.get("saved"), dict) else {}
    for one in found:
        mark = one.get("marker")
        if not mark:
            continue
        review = mark["review"]
        if review not in cache:
            cache[review] = saved_bodies(slug, pr, review)
        saved = cache[review].get(mark["finding"], set())
        ai = given.get(review)
        if isinstance(ai, dict) and isinstance(ai.get(mark["finding"]), str):
            saved = saved | {words(ai[mark["finding"]])}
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


OPS = {"pr_comments": pr_comments, "delete_ai": delete_ai, "comment_update": comment_update}
