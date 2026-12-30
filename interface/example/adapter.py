#!/usr/bin/env python3
"""An adapter with no agent behind it: Reword tidies the spaces in a comment. It says it cannot do the other jobs."""
import json
import re
import struct
import sys

NOT_HERE = "This example does not do that."


def read():
    size = struct.unpack("=I", sys.stdin.buffer.read(4))[0]
    return json.loads(sys.stdin.buffer.read(size))


def send(message):
    data = json.dumps(dict(message, interface=2)).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def hello(data):
    return {"name": "Tidy spaces", "version": "1.0.0", "problem": None}


# code fences, indented lines, indentation and inline code are kept as they are; other runs of spaces become one
KEPT = re.compile(r"(```[\s\S]*?(?:```|\Z)|~~~[\s\S]*?(?:~~~|\Z)|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\2(?!`)|^(?: {4}|\t).*$|^[ \t]+)|[ \t]+", re.M)


def improve(data):
    return {"results": [{"key": c["key"], "text": KEPT.sub(lambda m: m.group(1) or " ", c["thread"][-1]["body"]).strip("\n").rstrip(),
                         "error": None} for c in data["comments"]]}


def cannot(data):
    return {"results": [{"key": c["key"], "error": NOT_HERE} for c in data["comments"]]}


JOBS = {"hello": hello, "improve": improve, "reply": cannot, "check": cannot, "explain": cannot,
        "reviews": lambda data: {"reviews": []}, "addresses": lambda data: {"runs": []}}

try:
    request = read()
    job = JOBS.get(request["job"])
    if job:
        send({"ok": True, "output": job(request["input"])})
    else:
        send({"ok": False, "error": {"code": "unsupported", "message": NOT_HERE}})
except Exception as err:  # the person must always get an answer
    print(repr(err), file=sys.stderr)
    send({"ok": False, "error": {"code": "failed", "message": "The request could not be done. Try again."}})
