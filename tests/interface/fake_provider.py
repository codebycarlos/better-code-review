"""A provider for the tests that does every job. FAULT in its file name breaks one thing."""
import json
import os
import struct
import subprocess
import sys
import time
from pathlib import Path

FAULT = Path(sys.argv[0]).stem
STATE = Path(sys.argv[0]).with_suffix(".state")
SHA = "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a"
PROOF = [{"sha": "9c41d7e2b3a4958677685940312ab4c5d6e7f809", "path": "src/basket.ts", "quote": "+    this.total = 0"}]
TAG = "\U000E0041"


def result(job, comment):
    body = comment["thread"][-1]["body"]
    out = {"key": comment["key"], "text": "This is right."}
    if job == "improve":
        out["text"] = body
    if job == "reply":
        out["proof"] = PROOF
    if job == "check":
        out.update(answer="addressed", proof=PROOF)
    return out


def comments(job, data):
    results = [result(job, c) for c in data["comments"]][::-1]
    if FAULT == "missing_key":
        results = results[1:]
    if FAULT == "repeated_key":
        results.append(results[0])
    if FAULT == "unknown_key":
        results.append(dict(results[0], key="z"))
    if FAULT == "comment_error":
        results[0] = {"key": results[0]["key"], "error": "The file is too large."}
    if FAULT == "empty_comment_error":
        results[0] = {"key": results[0]["key"], "error": ""}
    if FAULT == "tag_characters":
        results[0]["text"] += TAG
    if FAULT == "zero_width":
        results[0]["text"] += "\u200b"
    if FAULT == "no_proof" and job == "check":
        del results[0]["proof"]
    if FAULT == "drops_code" and job == "improve":
        results[0]["text"] = "Nitpick: shorter."
        results[1]["text"] = "Shorter."
    if FAULT == "adds_link" and job == "ask":
        results[0]["text"] = "See https://example.com/x"
    return {"results": results}


def walkthrough(data):
    quote = "this.total = 0" if FAULT != "bad_quote" else "not there"
    return {"head_sha": SHA, "summary": "Emptying the basket resets its total.",
            "files": [{"path": "src/basket.ts", "status": "changed", "diff": "@@ -1 +1,2 @@\n clear() {\n+    this.total = 0"}],
            "changes": [{"title": "Clearing resets the total", "files": [{"path": "src/basket.ts"}],
                         "before": {"text": "It kept the old price.", "quote": "clear() {"},
                         "after": {"text": "It starts at 0.", "quote": quote}}]}


def saved():
    return json.loads(STATE.read_text()) if STATE.exists() else []


def review(data):
    reviews = saved()
    if FAULT != "two_reviews":
        for one in reviews:
            if one["state"] == "running":
                return {"id": one["id"]}
    one = {"format": 1, "id": "r%d" % len(reviews), "pr": data["pr"]["url"], "head_sha": SHA,
           "created_at": "2026-01-15T10:30:%02dZ" % len(reviews), "state": "running", "findings": [],
           "progress": {"text": "Reading", "done": 1, "total": 5}, "ticks": 0}
    if FAULT == "bad_progress":
        one["progress"] = {"done": "one"}
    if FAULT == "done_at_once":
        one["state"] = "done"
    STATE.write_text(json.dumps([one] + reviews))
    return {"id": one["id"]}


def reviews(data):
    found = saved()
    for one in found:
        if one["state"] == "running":
            one["ticks"] += 1
            if FAULT == "no_stop" and one["ticks"] > 4:
                one["state"] = "done"
    STATE.write_text(json.dumps(found))
    shown = [{k: v for k, v in one.items() if k != "ticks" and not (k == "progress" and one["state"] != "running")} for one in found]
    if FAULT == "forgets":
        shown = []
    return {"reviews": shown}


def stop(data):
    if FAULT != "stop_ignored":
        found = saved()
        for one in found:
            if one["id"] == data["id"] and one["state"] == "running":
                one["state"] = "stopped"
        STATE.write_text(json.dumps(found))
    return {}


def hello(data):
    jobs = ["review", "review_since", "reviews", "improve", "ask", "reply", "check", "walkthrough", "something_new"]
    if FAULT != "no_stop":
        jobs.append("stop")
    return {"name": "Fake", "version": "1", "jobs": jobs}


def main():
    size = struct.unpack("=I", sys.stdin.buffer.read(4))[0]
    request = json.loads(sys.stdin.buffer.read(size))
    job, data = request["job"], request["input"]
    if FAULT == "reads_to_the_end":
        sys.stdin.buffer.read()
    if FAULT == "hangs" and job == "improve":
        time.sleep(30)
    if FAULT == "child_holds_output" and job == "improve":
        subprocess.Popen([sys.executable, "-c", "import time; time.sleep(3)"], start_new_session=True)
    jobs = {"hello": hello, "review": review, "reviews": reviews, "stop": stop, "walkthrough": walkthrough}
    jobs.update({name: (lambda d, name=name: comments(name, d)) for name in ("improve", "ask", "reply", "check")})
    if job in jobs:
        answer = {"interface": 1, "ok": True, "output": jobs[job](data)}
    else:
        answer = {"interface": 1, "ok": False, "error": {"code": "unsupported", "message": "This provider cannot do that."}}
    if FAULT == "refuses" and job != "hello" and job in jobs:
        answer = {"interface": 1, "ok": False, "error": {"code": "failed", "message": "GitHub did not answer. Try again."}}
    if FAULT == "too_big" and job == "improve":
        answer["output"]["padding"] = "x" * 900000
    if FAULT == "no_message" and job == "improve":
        answer = {"interface": 1, "ok": False, "error": {"code": "failed"}}
    if FAULT == "prints_first":
        print("starting", flush=True)
    data = json.dumps(answer).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()
    if FAULT == "prints_after":
        os.write(1, b"done\n")


main()
