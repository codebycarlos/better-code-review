#!/usr/bin/env python3
"""Stands in for claude. Reads what to do from ~/fake.json and notes each call in ~/calls.jsonl."""
import json
import os
import re
import subprocess
import sys
import time

home = os.environ["HOME"]
args = sys.argv[1:]
if args[:2] == ["auth", "status"]:
    sys.exit(0)
try:
    with open(os.path.join(home, "fake.json")) as handle:
        fake = json.load(handle)
except OSError:
    fake = {}
prompt = sys.stdin.read()
skill = re.match(r"/(better-code-review:(\w+)) ?([\s\S]*)", prompt)
with open(os.path.join(home, "calls.jsonl"), "a") as handle:
    handle.write(json.dumps({"args": args, "prompt": prompt, "cwd_files": os.listdir("."),
                             "env": {k: v for k, v in os.environ.items() if k.startswith(("CLAUDE", "BASH_"))}}) + "\n")


def say(**event):
    print(json.dumps(event), flush=True)


loaded = []
if "--plugin-dir" in args and not fake.get("no_skill"):
    root = args[args.index("--plugin-dir") + 1]
    loaded = ["better-code-review:" + n for n in os.listdir(os.path.join(root, "skills"))]
say(type="system", subtype="init", slash_commands=loaded)
if skill and skill.group(2) == "review":
    time.sleep(fake.get("sleep", 0))
    if not fake.get("dies"):
        script = os.path.join(args[args.index("--plugin-dir") + 1], "scripts", "review.py")
        subprocess.run([sys.executable, script, skill.group(3)], stdout=subprocess.DEVNULL)
    say(type="result", is_error=False, result="All good, honest.")
    sys.exit(0)
time.sleep(fake.get("sleep", 0))
if fake.get("error"):
    say(type="result", is_error=True, result=fake["error"])
    sys.exit(1)
if "answer" in fake:
    answer = fake["answer"]
elif skill and skill.group(2) == "walkthrough":
    answer = {"summary": "Changes the total.", "changes": [{"title": "Total", "files": [{"path": "src/basket.ts"}]}]}
elif skill:
    given = json.loads(skill.group(3))
    answer = {"results": [{"key": c["key"], "text": "Please reset the total.", "answer": "unsure"}
                          for c in given["comments"]]}
else:
    answer = {"summary": "Fine.", "findings": []}
say(type="result", is_error=False, structured_output=answer)
