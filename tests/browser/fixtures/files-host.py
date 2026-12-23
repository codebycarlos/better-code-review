#!/usr/bin/env python3
"""A stand-in native host for files.spec.js: one review, and the `coverage` the test puts in PRR_STUB_COVERAGE (a JSON array)."""
import json
import os
import struct
import sys


def reply_to(msg):
    op = msg.get("op")
    base = {"v": 2, "ok": True}
    if op == "list_reviews":
        return dict(base, pick="stub-review", reviews=[{"id": "stub-review", "owner": "o", "repo": "r", "pr": "1", "head_sha": "", "created_at": "2026-12-20T00:00:00Z", "findings": 0}])
    if op == "get_review":
        out = dict(base, review={"id": "stub-review", "key": "o/r#1@x", "head_sha": "", "title": ""}, verdict={"decision": "Comment", "counts": {}},
                   findings=[], next=None, total=0, skipped=0)
        raw = os.environ.get("PRR_STUB_COVERAGE")
        if raw:
            out["coverage"] = json.loads(raw)
        return out
    return {"v": 2, "ok": False, "state": "github", "detail": "stub"}


def main():
    while True:
        head = sys.stdin.buffer.read(4)
        if len(head) < 4:
            return
        msg = json.loads(sys.stdin.buffer.read(struct.unpack("<I", head)[0]))
        data = json.dumps(reply_to(msg)).encode()
        sys.stdout.buffer.write(struct.pack("<I", len(data)) + data)
        sys.stdout.buffer.flush()


main()
