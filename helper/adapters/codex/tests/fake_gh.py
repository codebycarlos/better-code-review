#!/usr/bin/env python3
"""Stands in for gh. One invented pull request. What is written to it is kept in ~/github.json."""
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
