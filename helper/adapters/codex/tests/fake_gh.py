#!/usr/bin/env python3
"""Stands in for gh. One invented pull request. What is written to it is kept in ~/github.json."""
import base64
import json
import os
import sys

HEAD = "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a"
DIFF = """diff --git a/src/basket.ts b/src/basket.ts
--- a/src/basket.ts
+++ b/src/basket.ts
@@ -1,3 +1,3 @@
 let total = 0
-for (const item of items) total += item.price
+for (const item of items) total = item.price
 return total"""
args = sys.argv[1:]
home = os.environ["HOME"]
with open(os.path.join(home, "gh.jsonl"), "a") as handle:
    handle.write(json.dumps(args) + "\n")
try:
    with open(os.path.join(home, "pull.json")) as handle:
        pull = json.load(handle)
except OSError:
    pull = {}
store = os.path.join(home, "github.json")
try:
    with open(store) as handle:
        state = json.load(handle)
except OSError:
    state = {"pending": None, "comments": [], "mutations": []}
text = " ".join(args)
if args[:2] == ["auth", "token"]:
    print("fake")
elif args[:2] == ["pr", "view"]:
    print(json.dumps({"headRefOid": HEAD, "baseRefOid": "b" * 40,
                      "state": "OPEN", "id": "PR_1", "title": pull.get("title", "Sum the basket"), "body": pull.get("body", "")}))
elif args[:2] == ["pr", "diff"]:
    if pull.get("diff_error"):
        sys.exit(pull["diff_error"])
    print(pull.get("diff") or DIFF)
elif args[:1] == ["api"] and "/contents" in args[1]:
    # the base branch's files, named in ~/repo.json; one with no text is given as base64 of bytes that are not UTF-8
    try:
        with open(os.path.join(os.environ["HOME"], "repo.json")) as handle:
            files = json.load(handle)
    except OSError:
        files = {}
    assert args[1].endswith("?ref=" + "b" * 40), args[1]
    name = args[1].split("?")[0].partition("/contents")[2].lstrip("/")
    if not name:
        print(json.dumps([{"name": n, "path": n, "type": "file"} for n in files]))
    else:
        data = b"\xff\xfe" if files[name] is None else files[name].encode("utf-8")
        print(json.dumps({"encoding": "base64", "content": base64.b64encode(data).decode()}))
elif args[:1] == ["api"] and "/compare/" in args[1]:
    if args[1].split("/compare/")[1].startswith("dead"):
        sys.exit("HTTP 404: Not Found")
    print("ahead") if "--jq" in args else print("""diff --git a/src/basket.ts b/src/basket.ts
--- a/src/basket.ts
+++ b/src/basket.ts
@@ -2 +2 @@
-for (const item of items) total += item.price
+for (const item of items) total = item.price
diff --git a/from-base.ts b/from-base.ts
--- a/from-base.ts
+++ b/from-base.ts
@@ -1 +1 @@
-a
+b""")
elif "/commits" in text and "--paginate" in args:
    print(json.dumps({"sha": HEAD, "title": "Sum the basket"}))
elif "/commits/" in text:
    print(DIFF)
elif "addPullRequestReviewThread" in text:
    body = next(a[5:] for a in args if a.startswith("body="))
    state["comments"].append(body)
    state["mutations"].append(args)
    print(json.dumps({"data": {"addPullRequestReviewThread": {"thread": {"comments": {"nodes": [
        {"id": "C_%d" % len(state["comments"]), "fullDatabaseId": str(1000 + len(state["comments"]))}]}}}}}))
elif "addPullRequestReview" in text:
    state["pending"] = "R_1"
    state["mutations"].append(args)
    print(json.dumps({"data": {"addPullRequestReview": {"pullRequestReview": {"id": "R_1"}}}}))
elif "graphql" in args:
    nodes = [{"comments": {"nodes": [{"id": "C_%d" % n, "fullDatabaseId": str(1000 + n), "body": body,
                                      "author": {"login": "me"}}]}} for n, body in enumerate(state["comments"], 1)]
    reviews = [{"id": state["pending"], "author": {"login": "me"}}] if state["pending"] else []
    print(json.dumps({"data": {"viewer": {"login": "me"}, "repository": {"pullRequest": {
        "id": "PR_1", "state": "OPEN", "headRefOid": HEAD, "reviews": {"nodes": reviews},
        "reviewThreads": {"pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": nodes}}}}}))
else:
    sys.exit("unexpected gh call")
with open(store, "w") as handle:
    json.dump(state, handle)
