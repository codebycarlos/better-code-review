#!/usr/bin/env python3
"""A stand-in for `gh` that the app tests put first on PATH. It answers the calls post-review.py makes from files in
$STUB_GH_DIR, records each call in calls.jsonl, and talks to no network.

State files (all optional): merged (1 for a merged PR), ended (when it ended), author (the PR author, default someone), submitfail (the text gh prints when the submit call is refused), head (the PR head, default "a" * 40), prstate, viewer, reviews (JSON lines), newdiff (the PR's current
diff, answered to a call with --header), compare (the JSON the compare route answers, already filtered the way the --jq asks), commentinfo (the JSON a pending-comment lookup answers, default a pending comment of the viewer on PR 7 of acme/widgets), deletefail (the text printed when a comment delete is refused), reviewcomments (JSON lines, the comments the REST route
pulls/N/reviews/ID/comments answers, prcomments (JSON lines, the submitted comments pulls/N/comments answers), already filtered the way the --jq asks; adding a comment appends one and deleting one removes it).
Creating a review appends it to `reviews`, so a second run finds the pending review. A PUT on a review sets its body in `reviews`. A comment body with REFUSE_LINE is refused as a line comment and taken as a file comment. $STUB_GH_DELAY seconds
are slept before each comment is added, to make two posts overlap.
"""
import json
import os
import re
import sys
import time

state = os.environ["STUB_GH_DIR"]
args = sys.argv[1:]
stdin = sys.stdin.read() if "--input" in args else ""
with open(os.path.join(state, "calls.jsonl"), "a") as f:
    f.write(json.dumps({"args": args, "stdin": stdin}) + "\n")


def read(name, default=""):
    try:
        with open(os.path.join(state, name)) as f:
            return f.read()
    except OSError:
        return default


pull = re.compile(r"^repos/[^/]+/[^/]+/pulls/\d+$")
reviews = re.compile(r"^repos/[^/]+/[^/]+/pulls/\d+/reviews$")
events = re.compile(r"^repos/[^/]+/[^/]+/pulls/\d+/reviews/\d+/events$")
review_comments = re.compile(r"^repos/[^/]+/[^/]+/pulls/\d+/reviews/\d+/comments$")
pr_comments = re.compile(r"^repos/[^/]+/[^/]+/pulls/\d+/comments$")
review_one = re.compile(r"^repos/[^/]+/[^/]+/pulls/\d+/reviews/(\d+)$")


def flags(wanted):
    """The value of each `-f key=value` or `-F key=value` pair in args."""
    out = {}
    for i, a in enumerate(args[:-1]):
        if a in ("-f", "-F") and "=" in args[i + 1]:
            k, v = args[i + 1].split("=", 1)
            out[k] = v
    return {k: out.get(k) for k in wanted}
if args[:1] == ["api"] and len(args) > 1 and "/compare/" in args[1]:
    if not read("compare"):
        sys.stderr.write("stub gh: not found\n")
        sys.exit(1)
    sys.stdout.write(read("compare"))
elif args[:1] == ["api"] and len(args) > 1 and pull.match(args[1]) and "--header" in args:
    if not read("newdiff"):
        sys.stderr.write("stub gh: diff not available\n")
        sys.exit(1)
    sys.stdout.write(read("newdiff"))
elif args[:1] == ["api"] and len(args) > 1 and pull.match(args[1]):
    sys.stdout.write(json.dumps({"state": read("prstate", "open"), "draft": False, "merged": read("merged").strip() == "1", "ended": read("ended").strip() or None, "head": read("head", "a" * 40).strip(),
                                 "base": "b" * 40, "author": read("author", "someone").strip(), "url": "https://github.com/acme/widgets/pull/7"}))
elif args[:2] == ["pr", "view"] and "state,author,headRefOid" in args:
    sys.stdout.write(json.dumps({"state": "OPEN", "author": {"login": read("author", "someone").strip()}, "headRefOid": read("head", "a" * 40).strip()}))
elif args[:2] == ["api", "user"]:
    sys.stdout.write(read("viewer", "reviewer").strip() + "\n")
elif "--paginate" in args and any(review_comments.match(a) for a in args):
    sys.stdout.write(read("reviewcomments"))
elif "--paginate" in args and any(pr_comments.match(a) for a in args):
    sys.stdout.write(read("prcomments"))
elif "--paginate" in args:
    sys.stdout.write(read("reviews"))
elif "graphql" in args:
    time.sleep(float(os.environ.get("STUB_GH_DELAY", "0")))
    query = [a for a in args if a.startswith("query=")][0]
    if "deletePullRequestReviewComment" in query:
        if read("deletefail"):
            sys.stderr.write(read("deletefail").strip() + "\n")
            sys.exit(1)
        gone = flags(["id"])["id"]
        kept = [l for l in read("reviewcomments").splitlines() if l and json.loads(l).get("node_id") != gone]
        with open(os.path.join(state, "reviewcomments"), "w") as f:
            f.write("".join(l + "\n" for l in kept))
        sys.stdout.write(json.dumps({"data": {"deletePullRequestReviewComment": {"pullRequestReview": {"id": "PRR_1"}}}}))
        sys.exit(0)
    if "node(id" in query:
        info = json.loads(read("commentinfo", "null")) or {"state": "PENDING", "author": {"login": read("viewer", "reviewer").strip()},
                                                          "pullRequest": {"number": 7}, "repository": {"nameWithOwner": "acme/widgets"}}
        sys.stdout.write(json.dumps({"data": {"node": info}}))
        sys.exit(0)
    if "reviewThreads(first" in query or "comments(first:100,after" in query:
        # the reads of every comment, answered from the same rows as the REST route
        nodes = []
        for row in [json.loads(l) for l in read("reviewcomments").splitlines() if l] if "reviewThreads" in query else []:
            comment = {"id": row["node_id"], "databaseId": row["id"], "body": row["body"], "author": {"login": row["user"]},
                       "pullRequestReview": {"state": "PENDING"}}
            nodes.append({"id": "PRRT_%s" % row["id"], "isResolved": False, "path": row["path"], "line": row["line"], "diffSide": "RIGHT",
                          "subjectType": "LINE", "comments": {"nodes": [comment]}})
        field = "reviewThreads" if "reviewThreads" in query else "comments"
        pull = {"state": "OPEN", "author": {"login": read("author", "someone").strip()},
                field: {"nodes": nodes, "pageInfo": {"hasNextPage": False, "endCursor": None}}}
        sys.stdout.write(json.dumps({"data": {"viewer": {"login": read("viewer", "reviewer").strip()}, "repository": {"pullRequest": pull}}}))
        sys.exit(0)
    body = [a for a in args if a.startswith("body=")][0]
    if "REFUSE" in body and "REFUSE_LINE" not in body:
        sys.stderr.write("GraphQL: Line must be part of the diff\n")
        sys.exit(1)
    if "REFUSE_LINE" in body and "subjectType=FILE" not in args:
        sys.stderr.write("GraphQL: Line must be part of the diff\n")
        sys.exit(1)
    thread = {"id": "PRRT_1"}
    if "comments(first" in query:
        thread["comments"] = {"nodes": [{"id": "PRRC_1", "databaseId": 5001}]}
        put = flags(["path", "line", "startLine", "side", "body"])
        row = {"id": 5001, "node_id": "PRRC_1", "path": put["path"], "line": int(put["line"]) if put["line"] else None,
               "start_line": int(put["startLine"]) if put["startLine"] else None, "side": put["side"] or "RIGHT", "body": put["body"], "user": read("viewer", "reviewer").strip()}
        with open(os.path.join(state, "reviewcomments"), "a") as f:
            f.write(json.dumps(row) + "\n")
    sys.stdout.write(json.dumps({"data": {"addPullRequestReviewThread": {"thread": thread}}}))
elif args[:3] == ["api", "-X", "PUT"]:
    if "REFUSE" in stdin:
        sys.stderr.write("Validation failed\n")
        sys.exit(1)
    hit = review_one.match(args[3]) if len(args) > 3 else None
    if hit:
        rows = [json.loads(l) for l in read("reviews").splitlines() if l]
        for row in rows:
            if str(row.get("id")) == hit.group(1):
                row["body"] = json.loads(stdin).get("body", "")
        with open(os.path.join(state, "reviews"), "w") as f:
            f.write("".join(json.dumps(r) + "\n" for r in rows))
    sys.stdout.write("{}")
elif args[:3] == ["api", "-X", "DELETE"]:
    kept = [l for l in read("reviews").splitlines() if l and ("/%s" % json.loads(l)["id"]) != args[3][args[3].rindex("/"):]]
    with open(os.path.join(state, "reviews"), "w") as f:
        f.write("".join(l + "\n" for l in kept))
elif args[:1] == ["api"] and len(args) > 1 and events.match(args[1]):
    if read("submitfail"):
        sys.stderr.write(read("submitfail").strip() + "\n")
        sys.exit(1)
    sys.stdout.write(json.dumps({"id": 9001, "state": "COMMENTED", "html_url": "https://github.com/acme/widgets/pull/7#pullrequestreview-9001"}))
elif args[:1] == ["api"] and len(args) > 1 and reviews.match(args[1]) and "event" in stdin:
    sys.stdout.write(json.dumps({"id": 9002, "state": "COMMENTED", "html_url": "https://github.com/acme/widgets/pull/7#pullrequestreview-9002"}))
elif args[:1] == ["api"] and len(args) > 1 and reviews.match(args[1]):
    made = {"node_id": "PRR_new", "id": 9001, "state": "PENDING"}
    with open(os.path.join(state, "reviews"), "a") as f:
        f.write(json.dumps(dict(made, submitted_at=None, html_url="", user=read("viewer", "reviewer").strip())) + "\n")
    sys.stdout.write(json.dumps(made))
else:
    sys.stderr.write("stub gh: unexpected call %s\n" % args)
    sys.exit(1)
