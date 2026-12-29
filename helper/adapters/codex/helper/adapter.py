#!/usr/bin/env python3
"""A sample provider: every AI job with the Codex command line. See interface/INTERFACE.md.

With no argument it reads one request from Chrome. With --run ID it runs that review.
The helper talks to GitHub. Codex gets text and returns JSON.
"""
import re
import json
import os
import signal
import struct
import sys
import threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import jobs  # noqa: E402
import review  # noqa: E402
import reviews  # noqa: E402
from common import NAME, VERSION, Failure, cancel, config, find, gh  # noqa: E402


def hello(given):
    answer = {"name": NAME, "version": VERSION, "jobs": ["review", "review_since", "reviews", "stop"] + list(jobs.NAMES)}
    one = config()
    if one["model"]:
        name = re.sub(r"^gpt-([0-9.]+)-([a-z]+)$", lambda m: "GPT-%s %s" % (m[1], m[2].capitalize()), one["model"])
        answer["model"] = (name + (", %s effort" % one["effort"] if one["effort"] else ""))[:60]
    try:
        find("codex")
        gh(["auth", "token", "--hostname", "github.com"], timeout=5)
    except Failure as failure:
        answer["problem"] = str(failure)[:200]
    return answer


JOBS = {"hello": hello, "review": reviews.start, "reviews": reviews.listing, "stop": reviews.stop}
for _job in jobs.NAMES:
    JOBS[_job] = lambda given, job=_job: jobs.comments(job, given)


def handle(request):
    try:
        if request.get("interface") != 1:
            raise Failure("The helper and the extension do not match. Update one of them.", "version")
        job = JOBS.get(request.get("job"))
        if not job:
            raise Failure("This adapter cannot do that.", "unsupported")
        return {"ok": True, "output": job(request.get("input") or {})}
    except Failure as failure:
        return {"ok": False, "error": {"code": failure.code, "message": str(failure)[:200]}}
    except Exception as err:  # the person must always get an answer
        print(repr(err), file=sys.stderr)
        return {"ok": False, "error": {"code": "failed", "message": "The helper could not do this. Try again."}}


def watch():
    """The extension closes standard input to cancel."""
    while os.read(0, 4096):
        pass
    cancel()


def main():
    if sys.argv[1:2] == ["--run"]:
        review.run(sys.argv[2], int(sys.argv[3]))
        return
    try:
        size = struct.unpack("=I", sys.stdin.buffer.read(4))[0]
        request = json.loads(sys.stdin.buffer.read(size))
        if request.get("job") in jobs.NAMES:
            signal.signal(signal.SIGTERM, cancel)
            threading.Thread(target=watch, daemon=True).start()
        answer = handle(request)
    except (struct.error, ValueError, RecursionError, AttributeError):
        answer = {"ok": False, "error": {"code": "failed", "message": "The request could not be read. Try again."}}
    data = json.dumps(dict(answer, interface=1), ensure_ascii=False).encode("utf-8", "replace")
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()

if __name__ == "__main__":
    main()
