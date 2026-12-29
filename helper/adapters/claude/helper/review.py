"""One AI review. Your Claude gets your review request and runs as you set it up, with your plugins, skills and
permissions. What it finds goes into your pending review, which is never submitted by this code."""
import hashlib
import json
import os
import re

import checks
import pulls
import reviews
from common import DATA, Failure, find, gh, read_json, run_claude, structured

MARK = re.compile(r"<!--[ \t]*pr-review:1[ \t][^>]*?match=([A-Za-z0-9._:/#@+-]+)[^>]*-->")
THREADS = """query($owner:String!,$repo:String!,$pr:Int!,$after:String){viewer{login}
repository(owner:$owner,name:$repo){pullRequest(number:$pr){id state headRefOid
reviews(states:PENDING,first:10){nodes{id author{login}}}
reviewThreads(first:100,after:$after){pageInfo{hasNextPage endCursor}
nodes{comments(first:50){nodes{id fullDatabaseId body author{login}}}}}}}}"""
START = "mutation($pull:ID!){addPullRequestReview(input:{pullRequestId:$pull}){pullRequestReview{id}}}"
ADD = """mutation($review:ID!,$body:String!,$path:String!,$line:Int!,$side:DiffSide!){addPullRequestReviewThread(input:{
pullRequestReviewId:$review,body:$body,path:$path,line:$line,side:$side}){thread{comments(first:1){nodes{id fullDatabaseId}}}}}"""
TEXT = {"type": "string"}


def shape(**properties):
    return {"type": "object", "properties": properties, "required": list(properties), "additionalProperties": False}


SCHEMA = shape(reviewed={"type": "boolean"}, problem=TEXT, summary=TEXT, findings={"type": "array", "items": shape(
    path=TEXT, side={"type": "string", "enum": ["RIGHT", "LEFT"]}, line={"type": "integer"}, title=TEXT, body=TEXT,
    convention=TEXT)})
ASKED = ("Better Code Review started this review. Do not post, submit or send anything on GitHub. Return what you found "
         "as the structured answer, and Better Code Review adds each finding to the person's pending review. For each "
         "finding give the file's path, the line number (side RIGHT for a line of the new file, LEFT for a removed line) "
         "and the comment to post. convention is the name of the written rule it breaks, or empty. If you could not read "
         "the change, set reviewed to false and say why in problem.")


def plain(text, limit):
    """Text that is safe to put in a comment: no picture, hidden mark, link or mention."""
    text = checks.clean(str(text))
    text = re.sub(r"<!--[\s\S]*?(-->|$)", "", text)
    parts = checks.CODE.split(text)
    # a markdown link can leave the page with no scheme, as in [x](//host), so text that holds one is dropped
    # a reference definition can do the same, as in [1]: //host
    if any("](" in part or re.search(r"^[ \t>*+\-\d.)]*\[[^\]\n]+\]:\s*\S", part, re.M) for part in parts[::2]):
        return ""
    for n in range(0, len(parts), 2):
        part = re.sub(r"<(?=[A-Za-z/!])", "&lt;", parts[n])
        part = re.sub(r"(?:https?://|www\.|(?<![\w:/])//(?=[\w-]+\.[\w-]))[^\s()\]]+", "(link removed)", part, flags=re.I)
        parts[n] = checks.MENTION.sub(lambda m: "`%s`" % m.group(), part)
    return "".join(parts).strip()[:limit]


def findings_of(raw, files):
    """(finding, match) for each. One on a line GitHub takes no comment on is listed as not added, with no match."""
    lines = {(f["path"], side, n): text.strip() for f in files for side, n, _, text in f["lines"]}
    merged = {}
    for one in raw.get("findings", [])[:100]:
        where = (str(one.get("path", "")), str(one.get("side", "")), one.get("line"))
        body = plain(one.get("body", ""), 4000)
        if body and where in merged:
            merged[where]["body"] = (merged[where]["body"] + "\n\n" + body)[:8000]
        elif body:
            merged[where] = dict(one, body=body)
    out = []
    for (path, side, line), one in merged.items():
        finding = {"id": "f%d" % (len(out) + 1), "body": one["body"]}
        if path and side in ("RIGHT", "LEFT") and type(line) is int and line > 0:
            finding.update(path=path, side=side, line=line)
        title, convention = plain(one.get("title", ""), 200), plain(one.get("convention", ""), 200)
        if title:
            finding["title"] = title
        if convention:
            finding["convention"] = {"title": convention}
        match = ""
        if (path, side, line) in lines:
            text = lines[(path, side, line)]
            # which of the lines with these words it is, so that each gets its own key and an edit elsewhere keeps it
            before = sum(1 for (p, s, n), other in lines.items() if (p, s) == (path, side) and n < line and other == text)
            key = (path, side, text) + ((str(before),) if before else ())
            match = hashlib.sha256("\0".join(key).encode("utf-8", "replace")).hexdigest()[:16]
        else:
            finding["comment"] = not_added("That line is not part of the change on GitHub.")
        out.append((finding, match))
    return out


def read_threads(url):
    slug, number = pulls.target(url)
    owner, repo = slug.split("/")
    after, bodies, first = None, [], None
    while True:
        args = ["api", "graphql", "-f", "query=" + THREADS, "-f", "owner=" + owner, "-f", "repo=" + repo, "-F", "pr=%d" % number]
        data = json.loads(gh(args + (["-f", "after=" + after] if after else [])))["data"]
        pull, viewer = data["repository"]["pullRequest"], data["viewer"]["login"]
        first = first or pull
        for thread in pull["reviewThreads"]["nodes"]:
            bodies += [c for c in thread["comments"]["nodes"] if (c.get("author") or {}).get("login") == viewer]
        page = pull["reviewThreads"]["pageInfo"]
        if not page["hasNextPage"]:
            break
        after = page["endCursor"]
    pending = [r["id"] for r in first["reviews"]["nodes"] if (r.get("author") or {}).get("login") == viewer]
    marks = {}
    for comment in bodies:
        for match in MARK.findall(comment.get("body") or ""):
            marks[match] = comment
    return {"id": first["id"], "state": first["state"], "head": first["headRefOid"],
            "pending": pending[0] if pending else None, "marks": marks,
            "ids": {c.get("id") for c in bodies}}


def ids(comment):
    number = str(comment.get("fullDatabaseId") or "")
    out = {"node_id": comment["id"]} if comment.get("id") else {}
    if number.isdigit():
        out["id"] = int(number)
    return out


def not_added(why):
    return {"result": "not_added", "why": why[:200]}


def mutate(query, **fields):
    args = ["api", "graphql", "-f", "query=" + query]
    for name, value in fields.items():
        args += ["-F" if isinstance(value, int) else "-f", "%s=%s" % (name, value)]
    return json.loads(gh(args))["data"]


def add_comments(review_id, url, head, found):
    """Puts the findings in the person's own pending review. It never submits."""
    try:
        seen = read_threads(url)
    except (Failure, ValueError, KeyError, TypeError):
        for finding, _ in found:
            finding["comment"] = not_added("The threads on GitHub could not be read.")
        return
    pending, stopped = seen["pending"], ""
    for n, (finding, match) in enumerate(found):
        if match in seen["marks"]:
            finding["comment"] = dict(ids(seen["marks"][match]), result="already_there")
            continue
        reviews.progress(review_id, "Adding comments", n, len(found))
        if not stopped:
            try:
                current = read_threads(url) if pending else seen
                if current["head"] != head:
                    stopped = "New commits arrived during the review."
                elif pending and current["pending"] != pending:
                    stopped = "Your pending review was submitted or deleted."
                elif not pending:
                    pending = mutate(START, pull=current["id"])["addPullRequestReview"]["pullRequestReview"]["id"]
            except (Failure, ValueError, KeyError, TypeError):
                stopped = "GitHub could not be read."
        if stopped:
            finding["comment"] = not_added(stopped)
            continue
        body = "%s\n\n<!-- pr-review:1 review=%s finding=%s match=%s -->" % (finding["body"], review_id, finding["id"], match)
        try:
            data = mutate(ADD, review=pending, body=body, path=finding["path"], line=finding["line"], side=finding["side"])
            node = data["addPullRequestReviewThread"]["thread"]["comments"]["nodes"][0]
            finding["comment"] = dict(ids(node), result="added")
        except (Failure, ValueError, KeyError, TypeError, IndexError):
            try:
                there = read_threads(url)["marks"].get(match)
            except (Failure, ValueError, KeyError, TypeError):
                there = None
            finding["comment"] = dict(ids(there), result="added") if there else not_added("GitHub refused it.")
            stopped = "" if there else "An earlier comment could not be added."


def review(review_id):
    given = read_json(reviews.paths(review_id)[1])
    url = given["pr"]["url"]
    reviews.progress(review_id, "Claude is reviewing")
    head = pulls.view(url)["headRefOid"]
    reviews.save(review_id, head_sha=head)
    since = given.get("since_sha")
    request = given.get("instructions") or "Please do a PR review of " + url
    if since:
        request += "\n\nReview only the commits after " + since + "."
    folder = given["pr"].get("folder")
    cwd = folder if folder and os.path.isdir(folder) else str(DATA)
    args = [find("claude"), "-p", "--no-session-persistence", "--output-format", "stream-json", "--verbose",
            "--json-schema", json.dumps(SCHEMA), "--append-system-prompt", ASKED]
    _, result, err = run_claude(args, request, cwd, reviews.limit_seconds() + 30, group=False)
    answer = structured(result, err)
    if not answer.get("reviewed"):
        raise Failure(("Claude could not review this. " + plain(answer.get("problem", ""), 150)).strip()[:200])
    reviews.progress(review_id, "Adding comments")
    found = findings_of(answer, pulls.parse(pulls.diff(url)))
    add_comments(review_id, url, head, [(f, m) for f, m in found if m])
    done = {"state": "done", "findings": [f for f, _ in found]}
    summary = plain(answer.get("summary", ""), 4000)
    if summary:
        done["summary"] = summary
    if since:
        done["since_sha"] = since
        done["message"] = "Claude was asked to review only the commits after %s." % since[:7]
    reviews.save(review_id, **done)
