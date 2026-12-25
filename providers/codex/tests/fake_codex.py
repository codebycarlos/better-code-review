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
    sys.exit(fake["crash"])
with open(after("--output-last-message"), "w") as handle:
    handle.write(fake.get("raw") or json.dumps(fake.get("answer", {"summary": "Sums the basket.", "findings": []})))
