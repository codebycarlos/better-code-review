"""What happened after a comment, with no AI: reply_facts and since_check. Both only read.

A comment's line is followed through each later commit of the pull request, so `touches` says whether a commit changed that
line ("line"), only its file ("file") or neither (""). Commits come from the local clone first, else from GitHub,
one call for each. After a force push the old positions may be gone: then `changed` is None unless the clone still has the
commit the comment was made on.
"""
import json
import re

from ops import SHA, HostError, clones, github_comments as gc
from ops import ai_jobs, start

CALLERS = {name: ("github", "extension") for name in ("reply_facts", "since_check")}
FACTS_MAX = 10
CHECK_MAX = 100
COMMITS_MAX = 30
LISTED_MAX = 250                 # GitHub lists no more commits of a pull request than this
NEAR = 3
DIFF_MAX = 2000
DIFFS_MAX = 8000
PATCH_MAX = 1000000
THREAD_MAX = 20
BODY_MAX = 4000
CODE_AROUND = 15
CODE_MAX = 3000
FACTS_BYTES = 600000

PULL_COMMITS = (".[] | {sha: .sha, parents: [.parents[].sha], message: .commit.message, author: .author.login, "
                "date: .commit.committer.date}")
COMMENTS = (".[] | {id: .id, node_id: .node_id, in_reply_to_id: .in_reply_to_id, body: .body, user: .user.login, "
            "path: .path, line: .line, original_line: .original_line, original_start_line: .original_start_line, "
            "side: .side, subject_type: .subject_type, original_commit_id: .original_commit_id, created_at: .created_at, "
            "diff_hunk: .diff_hunk, review: .pull_request_review_id}")
REVIEWS = ".[] | {id: .id, state: .state, user: .user.login, commit_id: .commit_id, submitted_at: .submitted_at, body: .body}"
HUNK = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")


def allowed(msg, op):
    caller = msg.get("caller") if isinstance(msg, dict) else None
    if caller not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def ids_of(msg, most, least=1):
    ids = msg.get("comment_ids")
    listed = ids if isinstance(ids, list) else []
    fits = least <= len(listed) <= most if isinstance(ids, list) else False
    numbers = all(type(i) is int for i in listed)
    valid = fits if numbers else False
    if not valid:
        raise HostError("bad-message", "comment_ids must be %d to %d comment numbers" % (least, most))
    return ids


def is_sha(value):
    return bool(SHA.fullmatch(value)) if isinstance(value, str) else False


def blocks_of(patch):
    """[(old start, old count, new start, new count)] of the changed runs of one file's patch, context left out."""
    blocks, run, old, new, inside = [], None, 0, 0, False
    for line in patch.split("\n") + [" "]:
        hit = HUNK.match(line)
        sign = line[:1]
        if sign in ("-", "+"):
            if not inside:
                continue
            run = run or [old, 0, new, 0]
            if sign == "-":
                run[1] += 1
                old += 1
            else:
                run[3] += 1
                new += 1
            continue
        if run:
            blocks.append(tuple(run))
            run = None
        if hit:
            inside = True
            old = int(hit.group(1)) + (hit.group(2) == "0")
            new = int(hit.group(3)) + (hit.group(4) == "0")
        elif sign == " ":
            old += 1
            new += 1
    return blocks


def reaches(block, first, last, margin):
    start_, count = block[0], block[1]
    if not count:
        return first - margin < start_ <= last + margin
    ends_after = start_ + count - 1 >= first - margin
    return start_ <= last + margin if ends_after else False


def touched(blocks, first, last, margin=0):
    return any(reaches(b, first, last, margin) for b in blocks)


def moved(blocks, first, last):
    """Where lines first..last are after these changes."""
    def place(line, end):
        delta = 0
        for old, old_count, new, new_count in blocks:
            if line in range(old, old + old_count):
                return new + max(new_count - 1, 0) if end else new
            behind = old + old_count <= line
            if behind:
                delta += new_count - old_count
        return line + delta
    top = max(1, place(first, False))
    return top, max(top, place(last, True))


def near_hunk(hit, first, last):
    if first is None:
        return True
    start_, count = int(hit.group(1)), int(hit.group(2) or 1)
    ends_after = start_ + max(count, 1) - 1 >= first - NEAR
    return start_ <= last + NEAR if ends_after else False


def excerpt(patch, first, last):
    """The hunks of a patch that reach lines first..last; with none named, the start of the patch."""
    hunks = []
    for line in patch.split("\n"):
        hit = HUNK.match(line)
        if hit:
            hunks.append([near_hunk(hit, first, last), line])
        elif hunks:
            hunks[-1].append(line)
    text = "\n".join("\n".join(h[1:]) for h in hunks if h[0]).rstrip("\n")
    return text if len(text) <= DIFF_MAX else text[:DIFF_MAX] + "\n[diff cut]"


class Source:
    """Commits of one pull request, from the clone first, else GitHub. Each is read once."""

    def __init__(self, owner, repo, clone):
        self.slug, self.clone, self.cache = "%s/%s" % (owner, repo), clone, {}

    def has(self, sha):
        if not self.clone:
            return False
        return ai_jobs.git(self.clone, "cat-file", "-e", sha + "^{commit}") is not None

    def local_file(self, old, new, path):
        """{status, path, patch} of one file between two commits of the clone, {} for no change, None on failure."""
        listed = ai_jobs.git(self.clone, "diff", "--no-ext-diff", "-M", "--name-status", "-z", old, new, "--")
        if listed is None:
            return None
        parts = iter(listed.decode("utf-8", "replace").split("\0"))
        for code in parts:
            if not code:
                break
            status = code[:1]
            before = next(parts, "")
            after = next(parts, "") if status in ("R", "C") else before
            wanted = before == path if status != "C" else False
            if not wanted:
                continue
            names = sorted({before, after})
            patch = ai_jobs.git(self.clone, "diff", "--no-ext-diff", "--no-textconv", "--no-color", "-M", old, new, "--", *names)
            readable = len(patch) <= PATCH_MAX if patch is not None else False
            if not readable:
                return {"status": status, "path": after, "patch": None}
            text = patch.decode("utf-8", "replace")
            begin = text.find("\n@@ ")
            unchanged = "" if status == "R" else None
            return {"status": status, "path": after, "patch": text[begin + 1:] if begin >= 0 else unchanged}
        return {}

    def github_files(self, sha):
        if sha not in self.cache:
            try:
                data = json.loads(gc.gh(["api", "repos/%s/commits/%s" % (self.slug, sha)]))
                self.cache[sha] = data.get("files") or []
            except (gc.GitHubError, ValueError, AttributeError):
                self.cache[sha] = None
        return self.cache[sha]

    def file(self, commit, path):
        """What one commit did to path: {status, path, patch}, {} for nothing, None for unreadable."""
        sha, parents = commit["sha"], commit.get("parents") or []
        local = all(self.has(c) for c in [sha] + parents[:1]) if parents else False
        if local:
            return self.local_file(parents[0], sha, path)
        files = self.github_files(sha)
        if files is None:
            return None
        for one in files:
            previous = one.get("previous_filename") or one.get("filename")
            if previous != path:
                continue
            patch = one.get("patch")
            pure_rename = one.get("status") == "renamed" if not one.get("changes") else False
            if pure_rename:
                patch = patch or ""
            status = {"removed": "D", "renamed": "R", "added": "A"}.get(one.get("status"), "M")
            return {"status": status, "path": one.get("filename"), "patch": patch}
        return None if len(files) >= 300 else {}


def read_pull(msg, most, least=1):
    owner, repo, pr, _ = start.target(msg)
    slug = "%s/%s" % (owner, repo)
    ids = ids_of(msg, most, least)
    try:
        commits = gc.rows("repos/%s/pulls/%d/commits" % (slug, pr), PULL_COMMITS)
        comments = gc.rows("repos/%s/pulls/%d/comments" % (slug, pr), COMMENTS)
        head = gc.gh(["api", "repos/%s/pulls/%d" % (slug, pr), "--jq", ".head.sha"]).strip()
    except gc.GitHubError as err:
        raise HostError("github", "GitHub could not be read. Try again. (%s)" % str(err)[:120])
    commits = [c for c in commits if is_sha(c.get("sha"))]
    if not is_sha(head):
        raise HostError("github", "GitHub did not return this pull request.")
    given = msg.get("code_folder")
    clone = clones().find(owner, repo, "", given if isinstance(given, str) else "")
    return owner, repo, pr, ids, commits, comments, head, Source(owner, repo, clone)


def dated_after(commit, comment):
    made = str(commit.get("date") or "")
    asked = str(comment.get("created_at") or "")
    return made > asked


def follow(source, commits, comment, head):
    """What the commits after one comment did to its line and file."""
    path = comment.get("path") or ""
    end_line = comment.get("original_line") or comment.get("line")
    whole = True if comment.get("subject_type") == "file" else not end_line
    old_side = comment.get("side") == "LEFT"
    made_at = comment.get("original_commit_id") or ""
    order = [c["sha"] for c in commits]
    rewritten = made_at not in order
    if rewritten:
        since = [c for c in commits if dated_after(c, comment)]
    else:
        since = commits[order.index(made_at) + 1:]
    cut = []
    if len(commits) >= LISTED_MAX:
        cut.append("GitHub lists only %d commits of this pull request." % LISTED_MAX)
    if len(since) > COMMITS_MAX:
        cut.append("Only the first %d of %d commits since the comment were read." % (COMMITS_MAX, len(since)))
    lines = None
    by_line = not any((whole, old_side))
    if by_line:
        lines = (min(comment.get("original_start_line") or end_line, end_line), end_line)
    certain = not any((rewritten, cut))
    out, spent, name, in_file, in_line = [], 0, path, False, False
    for commit in since[:COMMITS_MAX]:
        merge = len(commit.get("parents") or []) > 1
        row = {"sha": commit["sha"], "message": str(commit.get("message") or "")[:500], "author": commit.get("author") or "",
               "date": commit.get("date") or "", "merge": merge, "touches": "", "path": name, "start": 0, "end": 0, "diff": ""}
        out.append(row)
        found = source.file(commit, name) if name else {}
        if found is None:
            certain, lines = False, None
            continue
        if not found:
            continue
        in_file = True
        row["touches"], row["path"], name = "file", found["path"], found["path"]
        if found["status"] == "D":
            if lines:
                row["touches"], in_line, lines = "line", True, None
            name = ""
            continue
        patch = found.get("patch")
        if patch is None:
            certain, lines = False, None
            continue
        blocks = blocks_of(patch)
        at = None if rewritten else lines
        if at:
            if touched(blocks, *at):
                row["touches"] = "line"
            in_line = any((in_line, touched(blocks, *at, margin=NEAR)))
            lines = moved(blocks, *at)
            row["start"], row["end"] = lines
        text = excerpt(patch, *(at or (None, None)))
        if spent + len(text) <= DIFFS_MAX:
            row["diff"], spent = text, spent + len(text)
    changed = None
    if rewritten:
        lines = None
        kept = all(source.has(c) for c in (made_at, head)) if is_sha(made_at) else False
        found = source.local_file(made_at, head, path) if kept else None
        if found == {}:
            changed, name = False, path
        elif found:
            name = found["path"]
            patch = found.get("patch")
            if whole:
                changed = True
            elif all((patch is not None, end_line, by_line)):
                first = comment.get("original_start_line") or end_line
                changed = touched(blocks_of(patch), first, end_line, NEAR)
    else:
        seen = in_line if by_line else in_file
        unread_side = old_side if in_file else False
        if seen:
            changed = None if unread_side else True
        elif certain:
            changed = False
    return {"commits": out, "changed": changed, "history_changed": rewritten, "made_at": made_at, "path_now": name, "lines": lines,
            "file_comment": whole, "old": old_side, "cut": cut}


def code_now(source, head, path, lines, hunk_line):
    readable = ai_jobs.plain_path(path) if path else False
    if not readable:
        return "", "none"
    owner, repo = source.slug.split("/")
    found, where = None, "clone"
    if source.has(head):
        found = ai_jobs.from_clone(source.clone, head, path)
    if found is None:
        found, where = ai_jobs.from_github(owner, repo, head, path), "github"
    if found is None:
        return "", "none"
    first, last = lines or (hunk_line or 1, hunk_line or 1)
    begin = max(1, first - CODE_AROUND)
    return "\n".join(ai_jobs.numbered(found, begin, last - begin + 1 + CODE_AROUND, CODE_MAX)), where


def root_of(comments, wanted):
    """(the thread's first comment, the thread), or (None, []) for a comment that is not on this pull request."""
    by = {c.get("id"): c for c in comments}
    one = by.get(wanted)
    if not one:
        return None, []
    root = by.get(one.get("in_reply_to_id")) or one
    thread = sorted((c for c in comments if root["id"] in (c.get("id"), c.get("in_reply_to_id"))), key=lambda c: c["id"])
    return root, thread


def shown(comment):
    return {"id": comment["id"], "node_id": comment.get("node_id") or "", "author": comment.get("user") or "",
            "body": gc.strip_marker(comment.get("body"))[:BODY_MAX]}


def reply_facts(msg):
    allowed(msg, "reply_facts")
    owner, repo, pr, ids, commits, comments, head, source = read_pull(msg, FACTS_MAX)
    try:
        viewer = gc.read_viewer()
    except gc.GitHubError:
        viewer = ""
    facts, used = {}, 0
    for wanted in ids:
        root, thread = root_of(comments, wanted)
        if not root:
            facts[str(wanted)] = {"missing": "That comment is not on this pull request."}
            continue
        found = follow(source, commits, root, head)
        hunk_line = root.get("line") or root.get("original_line")
        code, code_from = code_now(source, head, found["path_now"], found["lines"], hunk_line)
        kept = thread[:1] + thread[1:][-(THREAD_MAX - 1):]
        start_line, end_line = found.pop("lines") or (None, None)
        one = dict(found, id=wanted, root_id=root["id"], path=root.get("path") or "", line=end_line, start_line=start_line,
                   original_line=root.get("original_line"), diff_hunk=str(root.get("diff_hunk") or "")[-DIFF_MAX:],
                   last_id=thread[-1]["id"], code=code, code_from=code_from, thread=[shown(c) for c in kept])
        used += len(json.dumps(one))
        facts[str(wanted)] = one if used <= FACTS_BYTES else {"missing": "Too much to read at once. Ask for this one alone."}
    return {"head": head, "viewer": viewer, "facts": facts, "repo": "%s/%s" % (owner, repo), "pr": pr}


def is_review_of(review, viewer, comments):
    """A submitted review of the viewer's. One that only holds replies is not counted: GitHub makes one for each reply."""
    if review.get("user") != viewer:
        return False
    if review.get("state") == "PENDING":
        return False
    if not is_sha(review.get("commit_id")):
        return False
    if review.get("body"):
        return True
    if review.get("state") != "COMMENTED":
        return True
    mine = [c for c in comments if c.get("review") == review.get("id")]
    return any(not c.get("in_reply_to_id") for c in mine) if mine else True


def since_check(msg):
    allowed(msg, "since_check")
    owner, repo, pr, ids, commits, comments, head, source = read_pull(msg, CHECK_MAX, 0)
    try:
        viewer = gc.read_viewer()
        reviews = gc.rows("repos/%s/%s/pulls/%d/reviews" % (owner, repo, pr), REVIEWS)
    except gc.GitHubError as err:
        raise HostError("github", "GitHub could not be read. Try again. (%s)" % str(err)[:120])
    submitted = [r for r in reviews if is_review_of(r, viewer, comments)]
    review = max(submitted, key=lambda r: str(r.get("submitted_at") or ""), default=None)
    order = [c["sha"] for c in commits]
    out_review, pushed, new = None, None, None
    if review:
        out_review = {"sha": review["commit_id"], "submitted_at": review.get("submitted_at") or ""}
        if review["commit_id"] in order:
            pushed, new = False, len(order) - 1 - order.index(review["commit_id"])
        elif len(order) < LISTED_MAX:
            pushed = True
    answers = {}
    for wanted in ids:
        root, thread = root_of(comments, wanted)
        if not root:
            answers[str(wanted)] = {"missing": "That comment is not on this pull request."}
            continue
        found = follow(source, commits, root, head)
        later = [c for c in thread if c["id"] > wanted]
        answers[str(wanted)] = {"changed": found["changed"], "history_changed": found["history_changed"],
                                "made_at": root.get("original_commit_id") or "", "newer_commits": len(found["commits"]),
                                "newer_reply": any(c.get("user") != viewer for c in later)}
    takes_since = any("{since}" in arg for arg in start.commands()[1] or [])
    return {"head": head, "review": out_review, "force_pushed": pushed, "new_commits": new, "comments": answers,
            "since_command": takes_since}


OPS = {"reply_facts": reply_facts, "since_check": since_check}
