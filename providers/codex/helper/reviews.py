"""The saved reviews: one file each, which only a running review may change."""
import contextlib
import datetime
import fcntl
import json
import os
import re
import signal
import subprocess
import sys
import time
import uuid
from pathlib import Path

import pulls
from common import DATA, Failure, find, read_json, write_json

FOLDER = DATA / "reviews"
REVIEW_ID = re.compile(r"^codex-[0-9a-f]{12}$")
GRACE = 10


@contextlib.contextmanager
def locked(name):
    DATA.mkdir(parents=True, exist_ok=True)
    with open(DATA / name, "w") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        yield


def paths(review_id):
    return tuple(FOLDER / (review_id + end) for end in (".json", ".job", ".lock", ".log"))


def alive(review_id):
    """The review holds its lock for as long as it, or the Codex it started, is running."""
    try:
        with open(paths(review_id)[2]) as handle:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return True
    except OSError:
        pass
    return False


def save(review_id, **changes):
    """Changes a running review. One that has ended is never changed again."""
    with locked("save.lock"):
        review = read_json(paths(review_id)[0])
        if not review or review["state"] != "running":
            return False
        review.update(changes, updated_at=now())
        if review["state"] != "running":
            review.pop("progress", None)
        write_json(paths(review_id)[0], review)
        return True


def progress(review_id, text, done=None, total=None):
    save(review_id, progress=dict({"text": text}, **({"done": done, "total": total} if total else {})))


def now():
    # reviews sort by this, so two made in one second still need an order
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def every(url):
    found = []
    for path in FOLDER.glob("codex-*.json"):
        review = read_json(path)
        if not review or review["pr"].lower() != url.lower():
            continue
        if review["state"] == "running" and not alive(review["id"]):
            save(review["id"], state="failed", message="The review ended without a result. Run it again.")
            review = read_json(path)
        found.append(review)
    return sorted(found, key=lambda r: (r["created_at"], r["id"]), reverse=True)


def listing(given):
    out, size = [], 100
    for review in every(given["pr"]["url"]):
        size += len(json.dumps(review).encode("utf-8")) + 2
        if size > 890_000:
            break
        out.append(review)
    return {"reviews": out}


def start(given):
    url = given["pr"]["url"]
    pulls.target(url)
    find("codex")
    head = given["pr"].get("head_sha") or pulls.view(url)["headRefOid"]
    with locked("start.lock"):
        for review in every(url):
            if review["state"] == "running":
                return {"id": review["id"]}
        review_id = "codex-" + uuid.uuid4().hex[:12]
        record, job, lock, log = paths(review_id)
        write_json(job, given)
        with open(lock, "w") as held, open(log, "w") as said:
            fcntl.flock(held, fcntl.LOCK_EX)
            write_json(record, {"format": 1, "id": review_id, "pr": url, "head_sha": head, "created_at": now(),
                                "updated_at": now(), "state": "running", "findings": [],
                                "progress": {"text": "Codex is reviewing"}})
            child = subprocess.Popen([sys.executable, str(Path(__file__).resolve().parent / "provider.py"), "--run", review_id, str(held.fileno())],
                                     cwd=str(DATA), stdin=subprocess.DEVNULL, stdout=said, stderr=said,
                                     pass_fds=(held.fileno(),), start_new_session=True)
            write_json(job, dict(given, pid=child.pid))
    return {"id": review_id}


def stop(given):
    review_id = str(given["id"])
    if not REVIEW_ID.match(review_id) or not paths(review_id)[0].is_file():
        return {}
    # start.lock makes sure the process id has been written
    with locked("start.lock"):
        pid = (read_json(paths(review_id)[1]) or {}).get("pid")
    save(review_id, state="stopped", message="You stopped this review.")
    for number, wait in ((signal.SIGTERM, GRACE), (signal.SIGKILL, 5)):
        if not pid or not alive(review_id):
            return {}
        with contextlib.suppress(OSError):
            os.killpg(pid, number)
        until = time.monotonic() + wait
        while alive(review_id) and time.monotonic() < until:
            time.sleep(0.1)
    if alive(review_id):
        raise Failure("The review could not be ended. Try again.")
    return {}
