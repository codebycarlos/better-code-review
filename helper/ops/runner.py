"""One AI review: runs the `review` command of commands.json with the prompt on stdin, stops it after 45 minutes, and records
how it ended. The helper starts it as its own process, because a helper answers one request and exits.

usage: python3 -I runner.py <record.json> <prompt file>
"""
import json
import os
import signal
import subprocess
import sys
import tempfile
import time

LIMIT_SECONDS = 45 * 60
GRACE_SECONDS = 10
ANSWER_CHARS = 20000


def descendants(pid):
    """pid's children, their children and so on, from ps."""
    try:
        listed = subprocess.run(["ps", "-axo", "pid=,ppid="], capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.TimeoutExpired):
        return []
    children = {}
    for line in listed.splitlines():
        parts = line.split()
        if len(parts) == 2:
            children.setdefault(int(parts[1]), []).append(int(parts[0]))
    found, work = [], [pid]
    while work:
        for child in children.get(work.pop(), []):
            found.append(child)
            work.append(child)
    return found


def send(pids, number):
    for pid in pids:
        try:
            os.kill(pid, number)
        except OSError:
            pass


def born(pid):
    """When the process started: a reused number has another time."""
    return subprocess.run(["ps", "-o", "lstart=", "-p", str(pid)], capture_output=True, text=True,
                          env=dict(os.environ, LC_ALL="C", TZ="UTC")).stdout.strip()


def living(pid, since=None):
    try:
        os.waitpid(pid, os.WNOHANG)
    except OSError:
        pass
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    state = subprocess.run(["ps", "-o", "stat=", "-p", str(pid)], capture_output=True, text=True).stdout.strip()
    return bool(state) and not state.startswith("Z") and (not since or born(pid) == since)


def stop(pids):
    """SIGTERM, then SIGKILL for whatever is left after 10 seconds."""
    send(pids, signal.SIGTERM)
    end = time.monotonic() + GRACE_SECONDS
    while time.monotonic() < end and any(living(p) for p in pids):
        time.sleep(0.1)
    send([p for p in pids if living(p)], signal.SIGKILL)


def write(path, record):
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".tmp-")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(record, f)
    os.replace(tmp, path)


def main(record_path, prompt_path):
    with open(record_path, encoding="utf-8") as f:
        record = json.load(f)
    ended, code, out = "ended", None, ""
    with open(prompt_path, "rb") as prompt, tempfile.TemporaryFile() as log:
        os.unlink(prompt_path)
        env = dict(os.environ, **record["env"])
        try:
            proc = subprocess.Popen(record["command"], cwd=record["cwd"], env=env, stdin=prompt, stdout=log, stderr=subprocess.STDOUT)
        except OSError as err:
            proc, out = None, "The reviewer could not start: %s" % err
        if proc:
            limit = float(os.environ.get("REVIEW_EXT_LIMIT_SECONDS") or LIMIT_SECONDS)
            try:
                code = proc.wait(timeout=limit)
            except subprocess.TimeoutExpired:
                ended = "timeout"
                stop([proc.pid] + descendants(proc.pid))
                code = proc.wait()
            size = log.seek(0, os.SEEK_END)
            log.seek(max(0, size - ANSWER_CHARS * 4))
            out = log.read().decode("utf-8", "replace")[-ANSWER_CHARS:]
    write(record_path, dict(record, state=ended, exit_code=code, answer=out, finished_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
