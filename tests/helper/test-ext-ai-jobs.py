"""The helper's ai_start, ai_result and ai_cancel (helper/ops/ai_jobs.py).

Nothing here can bill or reach GitHub: the answer command is a stand-in script, `gh` is a stand-in, and HOME is the test's own."""
import base64
import json
import os
import signal
import stat
import sys
import time
import unittest
from unittest import mock
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))
sys.path.insert(0, str(HERE))

import ext_fixtures  # noqa: E402
from ops import HostError, ai_jobs, github, runner  # noqa: E402

SCRIPT = """#!/bin/sh
input=$(cat)
case "$input" in
  *SLEEP*) sleep 30 & echo $! > "$HOME/child"; wait ;;
  *FAIL*) echo "first" >&2; echo "denied for token sk-abc123def456 at $HOME/x" >&2; exit 3 ;;
  *BIG*) head -c 200000 /dev/zero | tr '\\0' a ;;
  *) printf '%s' "$input" > "$HOME/seen"; ls -A > "$HOME/listing"; printf '%s' '{"answer":"ok"}' ;;
esac
"""


class Base(unittest.TestCase):
    def setUp(self):
        self.home = ext_fixtures.temp_home(self)
        self.fake = self.home / "fake-answer"
        self.fake.write_text(SCRIPT)
        self.fake.chmod(self.fake.stat().st_mode | stat.S_IEXEC)
        self.commands({"answer": [str(self.fake)]})
        self.addCleanup(self.stop_all)

    def commands(self, data):
        path = self.home / ".config" / "ai-pr-review" / "commands.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data))

    def stop_all(self):
        for record in ai_jobs.records():
            if ai_jobs.current(record)["state"] in ai_jobs.ACTIVE:
                ai_jobs.ai_cancel({"caller": "github", "job": record["job"]})

    def msg(self, prompt="Hello", **kw):
        return dict({"caller": "github", "kind": "improve", "comment": "C_1", "prompt": prompt}, **kw)

    def ask(self, job):
        return ai_jobs.ai_result({"caller": "github", "job": job})

    def until(self, job, states=("done", "failed", "cancelled")):
        end = time.monotonic() + 15
        while time.monotonic() < end:
            reply = self.ask(job)
            if reply["job_state"] in states:
                return reply
            time.sleep(0.05)
        self.fail("the job did not end: %r" % reply)


class TestJobs(Base):
    def test_claude_with_its_tools_on_is_reported(self):
        for argv, is_open in ((["/x/claude", "-p"], True), (["/x/claude", "-p", "--tools", "Bash"], True), (["/x/claude", "-p", "--tools"], True),
                              (["/x/claude", "-p", "--tools", ""], False), (["/x/claude", "--tools=", "-p"], False), (["/x/codex", "exec"], False)):
            self.assertEqual(ai_jobs.tools_open(argv), is_open, argv)

    def test_claude_with_its_tools_on_is_never_run(self):
        claude = self.home / "claude"
        claude.write_text("#!/bin/sh\ntouch \"$HOME/ran\"\n")
        claude.chmod(0o755)
        self.commands({"answer": [str(claude), "-p"]})
        reply = ai_jobs.ai_start(self.msg())
        self.assertEqual((reply["started"], reply["reason"]), (False, "no-command"))
        time.sleep(0.2)
        self.assertFalse((self.home / "ran").exists())

    def test_an_answer_in_private_files_and_an_empty_folder(self):
        job = ai_jobs.ai_start(self.msg(about="x"))["job"]
        reply = self.until(job)
        self.assertEqual((reply["job_state"], reply["answer"], reply["about"]), ("done", '{"answer":"ok"}', "x"))
        self.assertEqual((self.home / "listing").read_text(), "")
        folder = Path(ai_jobs.folder())
        self.assertEqual(stat.S_IMODE(folder.stat().st_mode), 0o700)
        self.assertEqual({stat.S_IMODE(p.stat().st_mode) for p in folder.iterdir()}, {0o600})

    def test_the_same_job_has_the_same_id_whatever_the_tag_key(self):
        first = ai_jobs.ai_start(self.msg("<data-0123456789abcdef-comment>"))
        second = ai_jobs.ai_start(self.msg("<data-fedcba9876543210-comment>"))
        self.assertEqual((second["job"], second["reused"]), (first["job"], True))
        self.until(first["job"])
        self.assertEqual(ai_jobs.ai_start(self.msg("<data-0123456789abcdef-comment>"))["job"], first["job"])
        again = ai_jobs.ai_start(self.msg("<data-0123456789abcdef-comment>", again=True))["job"]
        self.assertNotEqual(again, first["job"])
        self.assertEqual(ai_jobs.ai_result({"caller": "github", "kind": "improve", "comment": "C_1"})["job"], again)

    def test_three_run_and_the_rest_wait_and_cancel_kills_the_group(self):
        jobs = [ai_jobs.ai_start(self.msg("SLEEP %d" % n))["job"] for n in range(4)]
        time.sleep(1.5)
        states = sorted(self.ask(j)["job_state"] for j in jobs)
        self.assertEqual(states, ["running", "running", "running", "waiting"])
        child = int((self.home / "child").read_text())
        for job in jobs:
            self.assertEqual(ai_jobs.ai_cancel({"caller": "github", "job": job}), {"cancelled": True})
            self.assertEqual(self.ask(job)["job_state"], "cancelled")
        time.sleep(0.2)
        self.assertFalse(runner.living(child))

    def test_a_job_that_is_being_cancelled_is_not_joined(self):
        job = ai_jobs.ai_start(self.msg("SLEEP"))["job"]
        self.until(job, ("running",))
        pid = ai_jobs.read_json(ai_jobs.job_path(job))["pid"]
        os.kill(pid, signal.SIGSTOP)          # held, so the cancel is still under way
        self.addCleanup(os.kill, pid, signal.SIGCONT)
        Path(ai_jobs.job_path(job)[:-5] + ".cancel").touch()
        second = ai_jobs.ai_start(self.msg("SLEEP"))
        self.assertEqual((second["reused"], second["job"] != job), (False, True))

    def test_the_time_limit(self):
        os.environ["REVIEW_EXT_ANSWER_LIMIT_SECONDS"] = "0.5"
        reply = self.until(ai_jobs.ai_start(self.msg("SLEEP"))["job"])
        self.assertEqual(reply["code"], "timeout")
        self.assertFalse(runner.living(int((self.home / "child").read_text())))

    def test_failures_give_a_code_and_one_safe_line(self):
        reply = self.until(ai_jobs.ai_start(self.msg("FAIL"))["job"])
        self.assertEqual((reply["code"], reply["detail"]), ("command-failed", "denied for token [hidden] at ~/x"))
        self.assertNotIn("answer", reply)
        self.assertEqual(self.until(ai_jobs.ai_start(self.msg("BIG"))["job"])["code"], "too-long")

    def test_the_command_gets_only_what_it_needs_of_the_environment(self):
        given = {"SOMETHING_PRIVATE": "1", "ANTHROPIC_BASE_URL": "u", "AWS_PROFILE": "p"}
        with mock.patch.dict(os.environ, given):
            env = ai_jobs.child_env("/bin", "/tmp/w")
        self.assertNotIn("SOMETHING_PRIVATE", env)
        self.assertEqual((env["ANTHROPIC_BASE_URL"], env["AWS_PROFILE"], env["PATH"], env["PWD"]), ("u", "p", "/bin", "/tmp/w"))
        self.assertEqual(env["HOME"], str(self.home))
        self.assertEqual(env["CLAUDE_CODE_DISABLE_ARTIFACT"], "1")

    def test_the_running_command_does_not_see_the_rest(self):
        self.fake.write_text("#!/bin/sh\ncat > /dev/null\necho \"seen=${SOMETHING_PRIVATE:-none}\"\n")
        with mock.patch.dict(os.environ, {"SOMETHING_PRIVATE": "1"}):
            reply = self.until(ai_jobs.ai_start(self.msg())["job"])
        self.assertEqual(reply["answer"], "seen=none")

    def test_no_command_and_old_jobs(self):
        job = ai_jobs.ai_start(self.msg())["job"]
        self.until(job)
        os.utime(ai_jobs.job_path(job), (0, 0))
        self.assertEqual(self.ask(job)["job_state"], "gone")
        self.commands({"review": ["x"]})
        self.assertEqual(ai_jobs.ai_result({"caller": "github"}), {"answer_command": "missing", "answer_open_tools": False})
        self.assertEqual(ai_jobs.ai_start(self.msg())["reason"], "no-command")

    def test_bad_messages(self):
        for extra in ({"prompt": ""}, {"prompt": "x" * 60001}, {"comment": "a b"}, {"caller": "page"}, {"code": {"head": "a" * 40, "path": "../x"}}):
            with self.assertRaises(HostError):
                ai_jobs.ai_start(dict(self.msg(), owner="acme", repo="widgets", pr="7", **extra) if "prompt" not in extra else self.msg(**extra))


class TestCode(Base):
    def setUp(self):
        super().setUp()
        old = github.gh
        self.addCleanup(lambda: setattr(github, "gh", old))
        github.gh = self.gh

    def gh(self, args):
        if "/contents/src/big.ts?" not in args[1]:
            raise RuntimeError("offline")
        text = "".join("line %d\n" % n for n in range(1, 3001))
        return json.dumps({"type": "file", "encoding": "base64", "content": base64.b64encode(text.encode()).decode()})

    def start(self, path):
        return ai_jobs.ai_start(self.msg(kind="ask", owner="acme", repo="widgets", pr="7",
                                         code={"head": "a" * 40, "path": path, "line": 2500, "diff_hunk": "@@ -1,2 +2500,2 @@\n+x"}))

    def test_the_file_around_the_line_from_github(self):
        reply = self.start("src/big.ts")
        self.assertEqual(reply["code_from"], "github")
        self.assertEqual(reply["supplied"], [{"path": "src/big.ts", "from": 1001, "to": 3000}])
        self.assertEqual(reply["cut"], ["src/big.ts: only lines 1001 to 3000 of 3000 are here."])
        self.until(reply["job"])
        self.assertIn("2500| line 2500", (self.home / "seen").read_text())

    def test_an_unreadable_file_gives_the_hunk_alone(self):
        reply = self.start("src/gone.ts")
        self.assertEqual((reply["code_from"], reply["supplied"]), ("none", [{"path": "src/gone.ts", "from": 2500, "to": 2501}]))
        self.until(reply["job"])
        self.assertIn("only the diff hunk", (self.home / "seen").read_text())


if __name__ == "__main__":
    unittest.main()
