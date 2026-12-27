"""Saved reviews: one JSON file each, in the format of the interface. Starting, listing and stopping them."""
import contextlib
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
from common import DATA, ROOT, Failure, config, now, read_json, write_json

FOLDER = DATA / "reviews"
GRACE = 10


@contextlib.contextmanager
def lock():
    DATA.mkdir(parents=True, exist_ok=True)
    with open(DATA / "reviews.lock", "w") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        yield


def paths(review_id):
    return tuple(FOLDER / (review_id + end) for end in (".json", ".job", ".run", ".log"))


def processes():
    ran = subprocess.run(["ps", "-axo", "pid=,ppid=,stat=,lstart="], capture_output=True, text=True,
                         env=dict(os.environ, LC_ALL="C", TZ="UTC"))
    found = {}
    for line in ran.stdout.splitlines():
        parts = line.split(None, 3)
        if len(parts) == 4 and not parts[2].startswith("Z"):
            found[int(parts[0])] = (int(parts[1]), parts[3].strip())
    return found


def born(pid):
    return processes().get(pid, (0, ""))[1]


def remember(review_id, pid):
    write_json(paths(review_id)[2], {"pid": pid, "born": born(pid)})


def alive(review_id):
    one = read_json(paths(review_id)[2])
    return bool(one) and born(one["pid"]) == one["born"] != ""


def tree(pid):
    """The process and everything it started."""
    now_running = processes()
    found = {pid} & set(now_running)
    while True:
        more = {p for p, (parent, _) in now_running.items() if parent in found} - found
        if not more:
            return found
        found |= more


def end(pids):
    """Asks them to end, and ends what is left after 10 seconds by force."""
    pids = set(pids) - {os.getpid()}
    for number, wait in ((signal.SIGTERM, GRACE), (signal.SIGKILL, 2)):
        for pid in pids:
            with contextlib.suppress(OSError):
                os.kill(pid, number)
        until = time.monotonic() + wait
        while time.monotonic() < until:
            with contextlib.suppress(OSError):
                os.waitpid(-1, os.WNOHANG)
            if not pids & set(processes()):
                return
            time.sleep(0.1)


def save(review_id, **changes):
    """Changes a running review. One that has ended is never changed again."""
    with lock():
        review = read_json(paths(review_id)[0])
        if not review or review["state"] != "running":
            return None
        review.update(changes, updated_at=now())
        if review["state"] != "running":
            review.pop("progress", None)
        write_json(paths(review_id)[0], review)
        return review


def progress(review_id, text, done=None, total=None):
    one = {"text": text[:80]}
    if total:
        one.update(done=done, total=total)
    return save(review_id, progress=one)


def every(url):
    found = []
    for path in FOLDER.glob("*.json"):
        review = read_json(path)
        if not isinstance(review, dict) or str(review.get("pr", "")).lower() != url.lower():
            continue
        if review.get("state") == "running" and not alive(review["id"]):
            review = save(review["id"], state="failed", message="The review ended without a result. Run it again.") or read_json(path)
        found.append(review)
    return sorted(found, key=lambda r: (r["created_at"], r["id"]), reverse=True)


def listing(url):
    out, size = [], 100
    for review in every(url):
        size += len(json.dumps(review).encode("utf-8")) + 2
        if size > 890_000:
            break
        out.append(review)
    return {"reviews": out}


def new(given, head):
    slug, number = pulls.target(given["pr"]["url"])
    review_id = "%s:%d:%s" % (slug.replace("/", ":").replace("-", "."), number, uuid.uuid4().hex[:12])
    review_id = review_id[-120:].lstrip(":.")
    review = {"format": 1, "id": review_id, "pr": given["pr"]["url"], "head_sha": head, "created_at": now(),
              "updated_at": now(), "state": "running", "findings": [], "progress": {"text": "Starting"}}
    record, job = paths(review_id)[:2]
    write_json(job, dict(given, id=review_id))
    remember(review_id, os.getpid())
    write_json(record, review)
    return review_id


def claim(given, head):
    """(id, new): the review running for this pull request, or a new one. One lock, so there is only ever one."""
    DATA.mkdir(parents=True, exist_ok=True)
    with open(DATA / "start.lock", "w") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        running = [r for r in every(given["pr"]["url"]) if r["state"] == "running"]
        if running:
            return running[0]["id"], False
        return new(given, head), True


def start(given):
    url = given["pr"]["url"]
    head = given["pr"].get("head_sha") or pulls.view(url)["headRefOid"]
    if not (ROOT / "skills" / "review" / "SKILL.md").is_file():
        raise Failure("The review skill file is missing.")
    review_id, fresh = claim(given, head)
    if not fresh:
        return {"id": review_id}
    with open(paths(review_id)[3], "w") as log:
        child = subprocess.Popen([sys.executable, str(ROOT / "helper" / "runner.py"), review_id], cwd=str(DATA),
                                 stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
    remember(review_id, child.pid)
    return {"id": review_id}


def stop(given):
    review_id = given["id"]
    if not re.fullmatch(r"[A-Za-z0-9._:-]+", str(review_id)) or not paths(review_id)[0].is_file():
        return {}
    one = read_json(paths(review_id)[2])
    if (read_json(paths(review_id)[0]) or {}).get("state") != "running":
        return {}
    pids = tree(one["pid"]) if one and alive(review_id) else set()
    save(review_id, state="stopped", message="You stopped this review.")
    end(pids)
    return {}


def running_any():
    return any((read_json(p) or {}).get("state") == "running" and alive(p.stem) for p in FOLDER.glob("*.json"))


def limit_seconds():
    return float(config()["review_minutes"]) * 60
