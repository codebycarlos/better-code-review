#!/usr/bin/env python3
"""Stands in for gh. One invented pull request. It can only read."""
import base64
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
    print(json.dumps({"headRefOid": "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a", "baseRefOid": "b" * 40,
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
else:
    sys.exit("unexpected gh call")
