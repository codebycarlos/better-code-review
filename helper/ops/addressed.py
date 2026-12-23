"""The request `addressed`: for each review comment the signed-in user wrote on a pull request, what GitHub shows has happened since.

Reads GitHub with `gh` and nothing else. It writes nothing, starts nothing and calls no model. It never says a comment was fixed:
the state is a fact about the thread or the lines, and the reader decides what it means.

The state of a comment, first match wins:

    Resolved             the thread is marked resolved on GitHub
    Outdated             GitHub no longer places the comment on the diff (new commits moved or removed its lines)
    Code changed nearby  the lines at or within 3 of the comment's line differ between the commit it was written on and the head now
    Replied              someone replied after it
    No change            the lines are the same and nobody replied
    Not known            the lines could not be compared (a file-level comment, a left-side comment, a patch GitHub left out)

Each row also carries the facts behind the state (resolved, outdated, changed, replies), the comment's link, a short excerpt, and
the changed hunk when the lines changed. The comments are the signed-in user's own, pending ones included (`pending` is true).
An answer is kept 60 seconds per pull request. Who may call it: a GitHub tab and the extension's own pages.
"""
import json
import re
import time

from ops import SHA, HostError, start
from ops import github

CALLERS = {"addressed": ("github", "extension")}
CACHE_SECONDS = 60
NEAR = 3
MAX_COMMENTS = 100
MAX_COMPARES = 5
THREAD_PAGES = 5
HUNK_LINES = 14
EXCERPT = 140
COMPARE_FILE_LIMIT = 300
STATES = ("Resolved", "Outdated", "Code changed nearby", "Replied", "No change", "Not known")
HUNK = re.compile(r"^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@")
HIDDEN = re.compile(r"<!--.*?-->", re.S)
QUERY = ("query($owner:String!,$repo:String!,$number:Int!,$after:String){repository(owner:$owner,name:$repo){pullRequest(number:$number)"
         "{reviewThreads(first:100,after:$after){pageInfo{hasNextPage endCursor} nodes{isResolved isOutdated comments(first:1){nodes{databaseId}}}}}}}")
_cache = {}


def now():
    return time.monotonic()


def text_of(value):
    return value if isinstance(value, str) else ""


def dict_of(value):
    return value if isinstance(value, dict) else {}


def dicts(value):
    rows = value if isinstance(value, list) else []
    return [r for r in rows if isinstance(r, dict)]


def number(value):
    if isinstance(value, bool):
        return 0
    return value if isinstance(value, int) else 0


def is_commit(value):
    return bool(SHA.fullmatch(text_of(value)))


def cached_for(key):
    """A copy of the answer kept under the key less than CACHE_SECONDS ago, or None."""
    hit = _cache.get(key)
    if not hit:
        return None
    age = now() - hit[0]
    return dict(hit[1]) if age < CACHE_SECONDS else None


def remember(key, value):
    _cache[key] = (now(), dict(value))


def json_lines(out):
    rows = []
    for text in out.splitlines():
        try:
            rows.append(json.loads(text))
        except ValueError:
            continue
    return dicts(rows)


def read_comments(slug, pr):
    out = github.gh(["api", "--paginate", "repos/%s/pulls/%s/comments" % (slug, pr), "--jq", ".[]"])
    return json_lines(out)


def login_of(row):
    return text_of(dict_of(row.get("user")).get("login")).lower()


def read_pending(slug, pr, login):
    """The signed-in user's pending review comments, or [] when there is no pending review."""
    out = github.gh(["api", "--paginate", "repos/%s/pulls/%s/reviews" % (slug, pr), "--jq", ".[]"])
    for row in json_lines(out):
        if login_of(row) != login.lower():
            continue
        if row.get("state") != "PENDING":
            continue
        got = github.gh(["api", "--paginate", "repos/%s/pulls/%s/reviews/%s/comments" % (slug, pr, number(row.get("id"))), "--jq", ".[]"])
        return json_lines(got)
    return []


def read_threads(owner, repo, pr):
    """{comment id: {"resolved", "outdated"}} for each review thread (keyed by its first comment)."""
    found = {}
    after = ""
    for _ in range(THREAD_PAGES):
        args = ["api", "graphql", "-f", "query=" + QUERY, "-f", "owner=" + owner, "-f", "repo=" + repo, "-F", "number=" + pr]
        if after:
            args += ["-f", "after=" + after]
        data = dict_of(json.loads(github.gh(args)))
        threads = dict_of(dict_of(dict_of(dict_of(data.get("data")).get("repository")).get("pullRequest")).get("reviewThreads"))
        for node in dicts(threads.get("nodes")):
            for first in dicts(dict_of(node.get("comments")).get("nodes")):
                found[number(first.get("databaseId"))] = {"resolved": node.get("isResolved") is True, "outdated": node.get("isOutdated") is True}
        info = dict_of(threads.get("pageInfo"))
        after = text_of(info.get("endCursor"))
        if info.get("hasNextPage") is not True:
            return found
    return found


def parse_patch(patch):
    """The hunks of a patch: each {"lines": its text lines, "marks": the old-file line numbers it removes or adds before}."""
    hunks = []
    current = None
    old = 0
    for line in text_of(patch).splitlines():
        m = HUNK.match(line)
        if m:
            current = {"lines": [line], "marks": []}
            hunks.append(current)
            old = int(m.group(1))
            continue
        if current is None:
            continue
        current["lines"].append(line)
        sign = line[:1]
        if sign == "-":
            current["marks"].append(old)
            old += 1
        elif sign == "+":
            current["marks"].append(old)
        elif sign == " ":
            old += 1
    return hunks


def nearby_hunk(hunks, line):
    """The first hunk that removes or adds a line at or within NEAR of `line` (an old-file number), or None."""
    for hunk in hunks:
        for mark in hunk["marks"]:
            if abs(mark - line) <= NEAR:
                return hunk
    return None


def file_entry(files, path):
    for row in files:
        if text_of(row.get("filename")) == path:
            return row
        if text_of(row.get("previous_filename")) == path:
            return row
    return None


def compare_files(slug, commit, head):
    """The files that differ between the commit and the head, or None when GitHub could not compare them."""
    if commit == head:
        return []
    try:
        data = json.loads(github.gh(["api", "repos/%s/compare/%s...%s" % (slug, commit, head)]))
    except (RuntimeError, ValueError):
        return None
    return dicts(dict_of(data).get("files"))


def comparable(comment):
    """True when the comment names a file and a line on the new side, which a compare can be checked against."""
    if not text_of(comment.get("path")):
        return False
    if number(comment.get("original_line")) < 1:
        return False
    return text_of(comment.get("side")) != "LEFT"


def changed_lines(files, comment):
    """(changed: True, False or None, the changed hunk's lines). None means the lines could not be compared."""
    if files is None:
        return None, []
    if not comparable(comment):
        return None, []
    path = text_of(comment.get("path"))
    line = number(comment.get("original_line"))
    entry = file_entry(files, path)
    if entry is None:
        cut_off = len(files) >= COMPARE_FILE_LIMIT
        return (None if cut_off else False), []
    if entry.get("status") == "removed":
        return True, []
    patch = entry.get("patch")
    if not isinstance(patch, str):
        return (False, []) if number(entry.get("changes")) == 0 else (None, [])
    hunk = nearby_hunk(parse_patch(patch), line)
    if hunk is None:
        return False, []
    return True, [text_of(x)[:300] for x in hunk["lines"][:HUNK_LINES]]


def state_of(resolved, outdated, changed, replies):
    if resolved:
        return "Resolved"
    if outdated:
        return "Outdated"
    if changed is True:
        return "Code changed nearby"
    if replies > 0:
        return "Replied"
    if changed is False:
        return "No change"
    return "Not known"


def excerpt(body):
    flat = " ".join(HIDDEN.sub("", text_of(body)).split())
    return flat if len(flat) <= EXCERPT else flat[:EXCERPT - 1] + "…"


def comment_url(slug, pr, row):
    link = text_of(row.get("html_url"))
    if link.startswith("https://github.com/%s/pull/" % slug):
        return link
    return "https://github.com/%s/pull/%s#discussion_r%s" % (slug, pr, number(row.get("id")))


def replies_after(everyone, root):
    """How many comments answer the root comment after it was written."""
    made = text_of(root.get("created_at"))
    count = 0
    for row in everyone:
        if number(row.get("in_reply_to_id")) != number(root.get("id")):
            continue
        if text_of(row.get("created_at")) > made:
            count += 1
    return count


def own_roots(everyone, pending, login):
    """The signed-in user's own first comments in their threads, pending ones last, each with a `_pending` flag."""
    out = []
    seen = set()
    for row in everyone + pending:
        if login_of(row) != login.lower():
            continue
        if row.get("in_reply_to_id"):
            continue
        cid = number(row.get("id"))
        if cid in seen:
            continue
        seen.add(cid)
        out.append(dict(row, _pending=row in pending))
    return out


def written_on(row):
    return text_of(row.get("original_commit_id")) or text_of(row.get("commit_id"))


def build_rows(slug, pr, roots, everyone, threads, head):
    commits = []
    for row in roots:
        commit = written_on(row)
        if is_commit(commit):
            if commit not in commits:
                commits.append(commit)
    compared = {c: compare_files(slug, c, head) for c in commits[:MAX_COMPARES]}
    rows = []
    for row in roots[:MAX_COMMENTS]:
        commit = written_on(row)
        changed, hunk = changed_lines(compared.get(commit), row)
        thread = dict_of((threads or {}).get(number(row.get("id"))))
        resolved = thread.get("resolved") is True
        outdated = thread.get("outdated") is True
        if row.get("line") is None:
            outdated = outdated or bool(number(row.get("original_line")))
        replies = 0 if row["_pending"] else replies_after(everyone, row)
        entry = {"id": number(row.get("id")), "path": text_of(row.get("path"))[:300], "line": number(row.get("original_line")),
                 "pending": row["_pending"], "state": state_of(resolved, outdated, changed, replies), "resolved": resolved,
                 "outdated": outdated, "changed": changed, "replies": replies, "url": comment_url(slug, pr, row),
                 "excerpt": excerpt(row.get("body")), "hunk": hunk, "compare_url": ""}
        if is_commit(commit):
            entry["compare_url"] = "https://github.com/%s/compare/%s...%s" % (slug, commit, head)
        rows.append(entry)
    return rows


def addressed(msg):
    caller = msg.get("caller") if isinstance(msg, dict) else None
    if caller not in CALLERS["addressed"]:
        raise HostError("not-allowed", "addressed is not open to this caller.")
    owner, repo, pr, _ = start.target(msg)
    pr = str(pr)
    slug = "%s/%s" % (owner, repo)
    out = {"login": "", "head": "", "comments": [], "total": 0, "counts": {s: 0 for s in STATES}, "threads_known": False, "unavailable": ""}
    key = ("addressed", slug, pr)
    hit = cached_for(key)
    if hit:
        return hit
    try:
        login = github.clean_login(github.gh(["api", "user", "--jq", ".login"]))
        out["login"] = login
        head = github.gh(["api", "repos/%s/pulls/%s" % (slug, pr), "--jq", ".head.sha"]).strip()
        if not is_commit(head):
            raise RuntimeError("gh gave no head commit")
        out["head"] = head
        everyone = read_comments(slug, pr)
        pending = read_pending(slug, pr, login)
        try:
            threads = read_threads(owner, repo, pr)
        except (RuntimeError, ValueError):
            threads = None
        out["threads_known"] = threads is not None
        roots = own_roots(everyone, pending, login)
        out["total"] = len(roots)
        out["comments"] = build_rows(slug, pr, roots, everyone, threads, head)
        for row in out["comments"]:
            out["counts"][row["state"]] += 1
    except (RuntimeError, ValueError) as err:
        out["unavailable"] = str(err)[:200]
        return out
    remember(key, out)
    return out


OPS = {"addressed": addressed}
