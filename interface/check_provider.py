#!/usr/bin/env python3
"""Checks that a provider follows INTERFACE.md. Needs Python 3.9 and nothing else.

    python3 interface/check_provider.py /full/path/to/my-provider
    python3 interface/check_provider.py /full/path/to/my-provider JOB INPUT.json

It starts your provider the way Chrome does, once for each question. With no job it asks for every job that
hello lists, with made-up input. With a job and a file it asks for that one, with the input in the file.
If your provider uses an AI, your own account pays for the calls.
Exit code: 0 when nothing is wrong, 1 when something is, 2 when it was called wrongly.
"""
import json
import os
import struct
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rules  # noqa: E402

ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop/"
BARE = "/usr/bin:/bin:/usr/sbin:/sbin"      # the short PATH Chrome can start with
CHROME_LIMIT = 1024 * 1024
GRACE = 2                                   # seconds between the end of input and the kill
POLL = 1
WAIT_FOR_REVIEW = 20
WAIT_FOR_REAL_REVIEW = 45 * 60

PR = {"url": "https://github.com/acme/app/pull/12", "head_sha": "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a"}
COMMENTS = [
    {"key": "a", "id": 1901, "path": "src/basket.ts", "line": 42, "thread": [
        {"author": "sam", "mine": True, "body": "Nitpick: I was wondering if maybe `total` should perhaps be reset here?"}]},
    {"key": "b", "path": "src/basket.ts", "line": 7, "thread": [
        {"author": "kim", "mine": False, "body": "Could this have a test for an empty basket?"}]},
]
MADE_UP = {
    "review": {"pr": PR, "instructions": "Look for bugs first."},
    "reviews": {"pr": PR},
    "stop": {"pr": PR, "id": "made-up-review"},
    "improve": {"pr": PR, "comments": COMMENTS, "request": "shorter"},
    "ask": {"pr": PR, "comments": COMMENTS, "request": "Is this right?"},
    "reply": {"pr": PR, "comments": COMMENTS},
    "check": {"pr": PR, "comments": COMMENTS},
    "walkthrough": {"pr": PR, "picture": True},
}


class Wrong(Exception):
    """One plain sentence about what the provider did."""


def limit(job, given):
    one = rules.JOBS.get(job, {"seconds": 10})
    if len(given.get("comments", [])) > 1:
        return one.get("seconds_for_several", one["seconds"])
    return one["seconds"]


def run(program, body, seconds):
    """Starts one copy and keeps its input open until it ends, as Chrome does. Returns what it printed and logged."""
    env = {k: v for k, v in os.environ.items() if k in ("HOME", "USER", "LOGNAME", "TMPDIR", "SHELL", "LANG", "SYSTEMROOT")}
    env["PATH"] = BARE if os.name == "posix" else os.environ.get("PATH", "")
    with tempfile.TemporaryFile() as log:
        try:
            child = subprocess.Popen([program, ORIGIN], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log,
                                     env=env, cwd=os.path.dirname(program))
        except OSError as err:
            raise Wrong("could not be started (%s). It must be a program file that you can run: chmod +x" % err.strerror)
        out = bytearray()

        def read():
            while True:
                chunk = child.stdout.read1(65536)
                if not chunk:
                    child.stdout.close()
                    return
                if len(out) <= CHROME_LIMIT * 2:
                    out.extend(chunk)

        def write():
            try:
                child.stdin.write(struct.pack("=I", len(body)) + body)
                child.stdin.flush()
            except OSError:
                pass

        reader = threading.Thread(target=read, daemon=True)
        reader.start()
        writer = threading.Thread(target=write, daemon=True)
        writer.start()
        end = time.monotonic() + seconds
        reader.join(seconds)
        try:
            child.wait(max(0.05, end - time.monotonic()))
            late = reader.is_alive()
        except subprocess.TimeoutExpired:
            late = True
        ended = child.poll() is not None

        def close():
            # closing waits for a write in progress, which never ends when the program does not read
            writer.join(0.5)
            if not writer.is_alive():
                try:
                    child.stdin.close()
                except OSError:
                    pass

        close()
        if late:
            try:
                child.wait(GRACE)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
            close()
        log.seek(0)
        said = log.read()[-2000:].decode("utf-8", "replace").strip().split("\n")[-1][:200]
    if late and ended:
        raise Wrong("ended, but a program it started still holds its standard output. Give that program its own")
    if late:
        raise Wrong("did not finish within %g seconds. Read only the bytes the length gives, answer, then exit. "
                    "Long work goes in a program of its own" % seconds)
    return bytes(out), said


def read_answer(out, said):
    if not out:
        raise Wrong("sent no answer. " + ("Its last error line: " + said if said else "It ended without saying why"))
    size = struct.unpack("=I", out[:4])[0] if len(out) >= 4 else -1
    if len(out) >= 4 and size > CHROME_LIMIT and all(32 <= b < 127 or b in (9, 10, 13) for b in out[:4]):
        raise Wrong("printed text on standard output before the answer (%r). Write logs to standard error"
                    % out[:30].decode("utf-8", "replace"))
    if size > rules.MAX_BYTES:
        raise Wrong("sent an answer of %d bytes. Keep the whole answer under %d bytes" % (size, rules.MAX_BYTES))
    if size < 0 or len(out) - 4 < size:
        raise Wrong("sent fewer bytes than its length says. Send 4 bytes of length, then that many bytes of JSON")
    if len(out) - 4 > size:
        raise Wrong("printed %d extra bytes on standard output after the answer. Send one answer and nothing else" % (len(out) - 4 - size))
    try:
        answer = json.loads(out[4:].decode("utf-8"))
        json.dumps(answer, ensure_ascii=False).encode("utf-8")
    except (ValueError, RecursionError):
        raise Wrong("sent an answer that is not JSON in UTF-8")
    if not isinstance(answer, dict) or not isinstance(answer.get("ok"), bool):
        raise Wrong('sent an answer without "ok": true or "ok": false')
    wrong = rules.shape("success" if answer["ok"] else "failure", answer, "answer")
    if wrong:
        raise Wrong("sent an answer in the wrong form: " + " ".join(wrong).rstrip("."))
    return answer


def ask(program, job, given):
    body = json.dumps({"interface": rules.SCHEMA["interface"], "job": job, "input": given}).encode("utf-8")
    return read_answer(*run(program, body, limit(job, given)))


class Check:
    def __init__(self, program, say):
        self.program, self.say = program, say
        self.wrong, self.unchecked = [], []

    def result(self, job, faults, good=""):
        self.say("%-12s %s" % (job, "wrong" if faults else "right: " + good))
        for fault in faults:
            line = "%s: %s" % (job, fault)
            self.say("    " + fault)
            self.wrong.append(line)

    def call(self, job, given, good="answered", more=None):
        """The output when it is right, or None. A calm refusal is not a mistake."""
        try:
            answer = ask(self.program, job, given)
        except Wrong as err:
            return self.result(job, ["The provider %s." % err])
        if not answer["ok"]:
            code, message = answer["error"]["code"], answer["error"]["message"]
            faults = list(rules.invisible(message, "error.message"))
            if code in ("unsupported", "version") and job != "hello":
                faults.append('It refused with the code "%s", but hello lists this job and it was asked with interface 1.' % code)
            elif job == "hello":
                faults.append("hello must work. It refused, and said: " + message)
            self.unchecked.append("a real answer to " + job)
            return self.result(job, faults, "refused, and says: " + message)
        output = answer["output"]
        faults = rules.output_problems(job, output, given)
        if not faults and more:
            faults = more(output)
        if faults:
            return self.result(job, faults)
        errors = ['%s could not do the comment "%s": %s' % (job, r["key"], r["error"]) for r in output.get("results", []) if "error" in r]
        self.result(job, [], good(output) if callable(good) else good)
        for line in errors:
            self.say("    " + line)
        return output

    def newest(self, given, review_id):
        output = self.call("reviews", {"pr": given["pr"]}, "lists the review")
        if output is None:
            return None
        for review in output["reviews"]:
            if review["id"] == review_id:
                return review
        return self.result("reviews", ["It does not return the review %s, which review started." % review_id])

    def reviewing(self, jobs, given, real):
        started = self.call("review", given, lambda o: "started " + o["id"])
        if started is None or "reviews" not in jobs:
            return
        one = started["id"]
        review = self.newest(given, one)
        if review is None:
            return
        if review["state"] != "running":
            return self.result("review", ["reviews must show the new review as running first, not %s." % review["state"]])
        again = self.call("review", given, "a second press joins the first")
        if again and again["id"] != one:
            self.result("review", ["A second press started another review. Return the running review's id."])
        if "progress" not in review:
            self.say("    The running review sends no progress, which is allowed.")
        if "stop" in jobs and not real and review.get("can_stop") is not False:
            stop = {"pr": given["pr"], "id": one}
            if self.call("stop", stop, "stopped") is None:
                return
            review = self.newest(given, one)
            if review and review["state"] not in ("stopped", "done"):
                return self.result("stop", ["reviews still says %s after stop. It must say stopped." % review["state"]])
            self.call("stop", stop, "stopping an ended review is not an error")
            return
        end = time.monotonic() + (WAIT_FOR_REAL_REVIEW if real else WAIT_FOR_REVIEW)
        while review and review["state"] == "running":
            if time.monotonic() > end:
                self.unchecked.append("a finished review")
                return
            time.sleep(5 if real else POLL)
            review = self.newest(given, one)


def check(program, job="", given=None, say=print):
    """Runs the check and returns what is wrong, one line each."""
    c = Check(program, say)
    hello = c.call("hello", {}, lambda o: "%s does %s" % (o["name"], ", ".join(o["jobs"]) or "nothing yet"))
    if hello is None:
        return c.wrong
    offered = [j for j in rules.JOBS if j in hello["jobs"] and j != "hello"]
    if job and job != "hello":
        if job not in offered:
            c.result(job, ["hello does not list this job."])
        elif job == "review":
            c.reviewing(offered, given, True)
        else:
            c.call(job, given)
    elif not job:
        if "review" in offered:
            since = {"since_sha": "9c41d7e2b3a4958677685940312ab4c5d6e7f809"} if "review_since" in hello["jobs"] else {}
            c.reviewing(offered, dict(MADE_UP["review"], **since), False)
            if "reviews" not in offered:
                say("    review without reviews is ignored, because nothing could show the result.")
        for one in offered:
            if one == "review" or ("review" in offered and one in ("reviews", "stop")):
                continue
            c.call(one, MADE_UP[one])
    try:
        odd = ask(program, "not_a_job", {})
        calm = not odd["ok"] and odd["error"]["code"] == "unsupported"
        c.result("unknown job", [] if calm else ['A job that does not exist must be refused with the code "unsupported".'], "refused")
    except Wrong as err:
        c.result("unknown job", ["The provider %s." % err])
    say("")
    missing = [j for j in rules.JOBS if j not in offered and j != "hello"]
    if missing and not job:
        say("Not offered, which is allowed: %s. Their buttons are hidden." % ", ".join(missing))
    if "review" in offered:
        c.unchecked.append("comments on GitHub")
    if c.unchecked:
        say("Not checked: %s." % ", ".join(dict.fromkeys(c.unchecked)))
    if c.wrong:
        say("%d thing%s to put right." % (len(c.wrong), "" if len(c.wrong) == 1 else "s"))
    else:
        say("Nothing wrong was found." if c.unchecked else "This provider follows the interface.")
    return c.wrong


def read_input(job, name):
    if job not in rules.JOBS or job == "hello":
        raise Wrong("%s is not a job. The jobs are: %s." % (job, ", ".join(j for j in rules.JOBS if j != "hello")))
    try:
        given = json.loads(Path(name).read_text(encoding="utf-8"))
    except (OSError, ValueError) as err:
        raise Wrong("%s could not be read as JSON (%s)." % (name, err))
    wrong = rules.shape(rules.JOBS[job]["input"], given, "input")
    keys = [] if wrong else [c["key"] for c in given.get("comments", [])]
    if len(keys) != len(set(keys)):
        wrong.append("input.comments uses a key twice.")
    if wrong:
        raise Wrong("%s is not a right input for %s: %s" % (name, job, " ".join(wrong)))
    return given


def main(argv):
    if len(argv) not in (1, 3) or argv[0].startswith("-"):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    try:
        job, given = (argv[1], read_input(argv[1], argv[2])) if len(argv) == 3 else ("", None)
    except Wrong as err:
        print(err, file=sys.stderr)
        return 2
    print("This makes real calls. If your provider uses an AI, your account pays.")
    return 1 if check(str(Path(argv[0]).resolve()), job, given) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
