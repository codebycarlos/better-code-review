#!/usr/bin/env python3
"""Stands in for codex. ~/fake.json says what it does, and ~/call.json keeps what it was given."""
import json
import os
import signal
import sys
import time

home = os.environ["HOME"]
try:
    with open(os.path.join(home, "fake.json")) as handle:
        fake = json.load(handle)
except OSError:
    fake = {}
args = sys.argv[1:]
after = lambda flag: args[args.index(flag) + 1]
with open(after("--output-schema")) as handle:
    schema = json.load(handle)
with open(os.path.join(home, "call.json"), "w") as handle:
    json.dump({"args": args, "env": dict(os.environ), "cwd_files": os.listdir("."), "prompt": sys.stdin.read(),
               "schema": schema, "pid": os.getpid()}, handle)
if fake.get("stubborn"):
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    open(os.path.join(home, "stubborn"), "w").close()
time.sleep(fake.get("sleep", 0))
if fake.get("crash"):
    print(fake.get("says", ""), file=sys.stderr)
    sys.exit(fake["crash"])
fields = schema["properties"]
if "results" in fields:
    # a full answer, as the real program must give: every field the schema names
    row = fields["results"]["items"]["properties"]
    blank = {"text": "Nitpick: please reset `total`.", "answer": "unsure", "view": "unsure", "note": "", "proof": []}
    answer = fake.get("answer") or {"results": [{"key": key} for key in row["key"]["enum"]]}
    answer["results"] = [dict({k: v for k, v in blank.items() if k in row}, **one) for one in answer["results"]]
else:
    answer = fake.get("answer", {"summary": "Sums the basket.", "findings": []})
    answer.setdefault("not_applicable", [])
with open(after("--output-last-message"), "w") as handle:
    handle.write(fake.get("raw") or json.dumps(answer))
