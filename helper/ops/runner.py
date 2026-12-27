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


def processes():
    """{pid: (parent, group, born)} of what is running, from ps. Zombies and that ps are left out."""
    try:
        ps = subprocess.Popen(["ps", "-axo", "pid=,ppid=,pgid=,stat=,lstart="], stdout=subprocess.PIPE, text=True,
                              env=dict(os.environ, LC_ALL="C", TZ="UTC"))
        listed = ps.communicate(timeout=10)[0]
    except (OSError, subprocess.TimeoutExpired):
        return {}
    found = {}
    for line in listed.splitlines():
        parts = line.split(None, 4)
        if len(parts) == 5 and int(parts[0]) != ps.pid and not parts[3].startswith("Z"):
            found[int(parts[0])] = (int(parts[1]), int(parts[2]), parts[4].strip())
    return found


def belonging(leader, since, known):
    """{pid: born} of what a run has now: the group its runner leads, what was seen before, and their children and groups.
    A process number cannot be reused while a group of that number has a member."""
    now = processes()
    found = {p for p, born_at in known.items() if p in now and now[p][2] == born_at}
    reused = since and leader in now and now[leader][2] != since
    if not reused:
        found |= {p for p, (_, group, _) in now.items() if p == leader or group == leader}
    while True:
        more = {p for p, (parent, group, _) in now.items() if p > 1 and (parent in found or group in found)} - found
        if not more:
            return {p: now[p][2] for p in found}
        found |= more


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


def stop(leader, since=None, spare=None):
    """SIGTERM to all a run started, then SIGKILL for what is left after 10 seconds. `leader` is the run's runner, born at `since`."""
    known, asked = {}, {spare}
    end = time.monotonic() + GRACE_SECONDS
    while time.monotonic() < end + 5:
        alive = belonging(leader, since, known)
        known.update(alive)
        left = sorted(set(alive) - {spare}, key=lambda p: p != leader)
        if not left:
            return
        if time.monotonic() >= end:
            send(left, signal.SIGKILL)
        else:
            send([p for p in left if p not in asked], signal.SIGTERM)
            asked.update(left)
        time.sleep(0.1)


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
                stop(os.getpid(), spare=os.getpid())   # what it left running
            except subprocess.TimeoutExpired:
                ended = "timeout"
                stop(os.getpid(), spare=os.getpid())
                code = proc.wait()
            size = log.seek(0, os.SEEK_END)
            log.seek(max(0, size - ANSWER_CHARS * 4))
            out = log.read().decode("utf-8", "replace")[-ANSWER_CHARS:]
    write(record_path, dict(record, state=ended, exit_code=code, answer=out, finished_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
