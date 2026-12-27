#!/usr/bin/env python3
"""Stands in for gh. One invented pull request. It can only read."""
import json
import os
import sys

args = sys.argv[1:]
home = os.environ["HOME"]
with open(os.path.join(home, "gh.jsonl"), "a") as handle:
    handle.write(json.dumps(args) + "\n")
try:
    with open(os.path.join(home, "pull.json")) as handle:
        pull = json.load(handle)
except OSError:
    pull = {}
if args[:2] == ["auth", "token"]:
    print("fake")
elif args[:2] == ["pr", "view"]:
    print(json.dumps({"headRefOid": "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a",
                      "title": pull.get("title", "Sum the basket"), "body": pull.get("body", "")}))
elif args[:2] == ["pr", "diff"]:
    if pull.get("diff_error"):
        sys.exit(pull["diff_error"])
    print(pull.get("diff") or """diff --git a/src/basket.ts b/src/basket.ts
--- a/src/basket.ts
+++ b/src/basket.ts
@@ -1,3 +1,3 @@
 let total = 0
-for (const item of items) total += item.price
+for (const item of items) total = item.price
 return total""")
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
else:
    sys.exit("unexpected gh call")
