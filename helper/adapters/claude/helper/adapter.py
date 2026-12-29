#!/usr/bin/env python3
"""The program Chrome starts. It reads one request, sends one answer and exits. See interface/INTERFACE.md."""
import json
import os
import signal
import struct
import sys
import threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import jobs  # noqa: E402
import reviews  # noqa: E402
from common import NAME, ROOT, Failure, config, find, gh, kill_children, manifest  # noqa: E402

SHORT = ("improve", "ask", "reply", "check")


def hello(given):
    has = lambda skill: (ROOT / "skills" / skill / "SKILL.md").is_file()
    offered = (["review", "review_since", "reviews", "stop"] if has("review") else []) + [s for s in SHORT if has(s)]
    answer = {"name": NAME, "version": manifest()["version"], "jobs": offered}
    one = config()
    model = one["model"].capitalize() if one["model"].isalpha() else one["model"]
    if model:
        answer["model"] = ("%s, %s effort" % (model, one["effort"]))[:60]
    try:
        find("claude")
        gh(["auth", "token", "--hostname", "github.com"], timeout=5)
    except Failure as failure:
        answer["problem"] = str(failure)[:200]
    return answer


JOBS = {"hello": hello, "review": reviews.start, "reviews": lambda g: reviews.listing(g["pr"]["url"]),
        "stop": reviews.stop}
for _job in ("improve", "ask", "reply", "check"):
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


def cancel(*_):
    kill_children()
    os._exit(1)


def watch():
    while os.read(0, 4096):
        pass
    cancel()


def read_exactly(size):
    data = b""
    while len(data) < size:
        chunk = os.read(0, size - len(data))
        if not chunk:
            sys.exit(1)
        data += chunk
    return data


def main():
    signal.signal(signal.SIGTERM, cancel)
    size = struct.unpack("=I", read_exactly(4))[0]
    request = json.loads(read_exactly(size))
    if request.get("job") in SHORT:
        threading.Thread(target=watch, daemon=True).start()
    data = json.dumps(dict(handle(request), interface=1), ensure_ascii=False).encode("utf-8", "replace")
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


if __name__ == "__main__":
    main()
