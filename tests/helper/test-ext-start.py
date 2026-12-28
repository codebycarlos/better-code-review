"""The helper's start_review and cancel_review (helper/ops/start.py).

Nothing here can bill: the review command of commands.json is a stand-in script that sleeps, and HOME is a folder of the test's own."""
import json
import os
import stat
import subprocess
import sys
import threading
import time
import unittest
from unittest import mock
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))
sys.path.insert(0, str(HERE))

import ext_fixtures  # noqa: E402
from ops import HostError, runner, start, store  # noqa: E402


class Base(unittest.TestCase):
    def setUp(self):
        self.home = ext_fixtures.temp_home(self)
        old_extra = start.EXTRA_PATH
        start.EXTRA_PATH = ()
        self.addCleanup(lambda: setattr(start, "EXTRA_PATH", old_extra))
        clone = self.home / "Code" / "widgets"
        (clone / ".git").mkdir(parents=True)
        (clone / ".git" / "config").write_text('[remote "origin"]\n\turl = git@github.com:acme/widgets.git\n')
        (clone / ".git" / "HEAD").write_text("ref: refs/heads/main\n")
        self.reviewer = self.home / "reviewer"
        self.reviewer.write_text("#!/bin/sh\ncat > /dev/null\nsleep 30\n")
        self.reviewer.chmod(self.reviewer.stat().st_mode | stat.S_IEXEC)
        self.commands([str(self.reviewer), "{pr}"])
        self.addCleanup(self.stop_all)

    def commands(self, review):
        path = self.home / ".config" / "ai-pr-review" / "commands.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"review": review}))

    def stop_all(self):
        for pr in range(1, 10):
            record = start.read_record("acme-widgets-%d" % pr)
            if record and start.alive(record):
                runner.stop(record["pid"], record.get("born"))

    def msg(self, **kw):
        return dict({"v": 2, "caller": "github", "owner": "acme", "repo": "widgets", "pr": "7", "prompt": "Review it.",
                     "folder": str(self.home / "Code" / "widgets")}, **kw)


class TestStart(Base):
    def test_a_review_starts_and_is_recorded(self):
        self.assertEqual(start.start_review(self.msg()), {"started": True})
        record = start.read_record("acme-widgets-7")
        self.assertEqual(record["command"], [str(self.reviewer), "https://github.com/acme/widgets/pull/7"])
        self.assertEqual(record["state"], "running")

    def test_names_that_join_the_same_way_have_their_own_files(self):
        self.assertNotEqual(start.stem_of("a-b", "c", 7), start.stem_of("a", "b-c", 7))
        self.assertEqual(start.stem_of("acme", "my-widgets", 7), "acme-my-widgets-7")

    def test_a_record_saved_under_the_earlier_name_is_still_read(self):
        os.makedirs(start.folder())
        stem = start.stem_of("a-b", "widgets", 7)
        earlier = Path(start.record_path("a-b-widgets-7"))
        earlier.write_text(json.dumps({"state": "done"}))
        self.assertEqual(start.read_record(stem), {"state": "done"})
        self.assertTrue(Path(start.record_path(stem)).exists())
        self.assertTrue(earlier.exists())

    def test_a_running_record_under_the_earlier_name_is_not_copied(self):
        os.makedirs(start.folder())
        stem = start.stem_of("a-b", "widgets", 7)
        Path(start.record_path("a-b-widgets-7")).write_text(json.dumps({"state": "running", "pid": os.getpid()}))
        with mock.patch.object(runner, "living", return_value=True):
            self.assertEqual(start.read_record(stem)["state"], "running")
        self.assertFalse(Path(start.record_path(stem)).exists())

    def test_why_a_review_does_not_start(self):
        start.start_review(self.msg())
        self.assertEqual(start.start_review(self.msg())["reason"], "busy-pr")
        start.start_review(self.msg(pr="8"))
        start.start_review(self.msg(pr="9"))
        self.assertEqual(start.start_review(self.msg(pr="6"))["reason"], "busy-total")
        self.assertEqual(start.start_review(self.msg(repo="other"))["reason"], "busy-total")

    def test_no_command_a_removed_one_and_no_clone(self):
        self.assertEqual(start.start_review(self.msg(folder=""))["reason"], "no-clone")
        self.commands([str(self.home / "gone")])
        self.assertEqual(start.start_review(self.msg())["reason"], "moved")
        self.commands("not a list")
        self.assertEqual(start.start_review(self.msg())["reason"], "no-command")

    def test_a_bad_message_or_caller_is_refused(self):
        for extra in ({"prompt": ""}, {"prompt": "/clear"}, {"owner": "../x"}, {"pr": "0"}, {"caller": "web page"}):
            with self.assertRaises(HostError):
                start.start_review(self.msg(**extra))
        self.assertIsNone(start.read_record("acme-widgets-7"))


class TestCancel(Base):
    def test_cancel_stops_the_running_review(self):
        start.start_review(self.msg())
        pid = start.read_record("acme-widgets-7")["pid"]
        time.sleep(0.3)
        self.assertEqual(start.cancel_review(self.msg()), {"cancelled": True})
        self.assertFalse(runner.living(pid))
        self.assertEqual(start.read_record("acme-widgets-7")["state"], "cancelled")

    def test_cancel_with_nothing_running_does_nothing(self):
        self.assertEqual(start.cancel_review(self.msg())["reason"], "not-running")

    def script(self, body):
        self.reviewer.write_text("#!/bin/sh\ncat > /dev/null\n" + body + "\n")

    def left_behind(self, name):
        """The process number a reviewer wrote to a file of this name, once it is there."""
        path = self.home / name
        end = time.monotonic() + 10
        while time.monotonic() < end and not (path.exists() and path.read_text().endswith("\n")):
            time.sleep(0.05)
        pid = int(path.read_text().split()[0])
        self.addCleanup(runner.send, [pid], 9)
        return pid

    def test_a_normal_end_leaves_nothing_running(self):
        self.script("sleep 77 > /dev/null 2>&1 & echo $! > '%s/orphan'" % self.home)
        start.start_review(self.msg())
        pid = self.left_behind("orphan")
        end = time.monotonic() + 15
        while time.monotonic() < end and runner.living(pid):
            time.sleep(0.05)
        self.assertFalse(runner.living(pid))

    def test_no_second_review_while_the_first_is_stopping(self):
        self.script("trap '' TERM\necho $$ > '%s/trapped'\nsleep 30" % self.home)
        start.start_review(self.msg())
        self.left_behind("trapped")
        with mock.patch.object(runner, "GRACE_SECONDS", 3):
            stopping = threading.Thread(target=start.cancel_review, args=(self.msg(),))
            stopping.start()
            time.sleep(1)
            early = start.start_review(self.msg())
            stopping.join()
        self.assertEqual(early["reason"], "busy-pr")
        self.assertEqual(start.read_record("acme-widgets-7")["state"], "cancelled")
        self.assertTrue(start.start_review(self.msg())["started"])

    def test_a_crash_while_stopping_does_not_block_the_next_review(self):
        dead = {"state": "stopping", "pid": 999999, "born": "x"}
        self.assertTrue(start.alive(dict(dead, stopping_at=time.time())))
        self.assertFalse(start.alive(dict(dead, stopping_at=time.time() - 60)))

    def test_stop_ends_a_program_whose_parent_has_ended(self):
        self.script("(sleep 78 & echo $! > '%s/orphan')\nsleep 30" % self.home)
        start.start_review(self.msg())
        pid = self.left_behind("orphan")
        start.cancel_review(self.msg())
        self.assertFalse(runner.living(pid))

    def test_stop_ends_a_program_started_during_the_stop(self):
        self.script("trap 'sleep 77 & echo $! > \"%s/late\"' TERM\n: > \"%s/ready\"\nsleep 30\nsleep 30" % (self.home, self.home))
        start.start_review(self.msg())
        end = time.monotonic() + 20
        while not os.path.exists("%s/ready" % self.home) and time.monotonic() < end:
            time.sleep(0.05)
        with mock.patch.object(runner, "GRACE_SECONDS", 3):
            start.cancel_review(self.msg())
        self.assertFalse(runner.living(self.left_behind("late")))

    def test_the_time_limit_ends_a_program_whose_parent_has_ended(self):
        self.script("(sleep 76 & echo $! > '%s/orphan')\nsleep 30" % self.home)
        with mock.patch.dict(os.environ, {"REVIEW_EXT_LIMIT_SECONDS": "1"}):
            start.start_review(self.msg())
        pid = self.left_behind("orphan")
        end = time.monotonic() + 20
        while time.monotonic() < end and start.read_record("acme-widgets-7")["state"] == "running":
            time.sleep(0.1)
        self.assertEqual(start.read_record("acme-widgets-7")["state"], "timeout")
        self.assertFalse(runner.living(pid))

    def test_a_group_whose_number_was_reused_is_left_alone(self):
        other = subprocess.Popen(["sleep", "30"], start_new_session=True)
        self.addCleanup(other.wait)
        self.addCleanup(other.kill)
        runner.stop(other.pid, "Mon Jan  1 00:00:00 2001")
        self.assertIsNone(other.poll())

    def test_a_repository_whose_name_starts_with_a_dot(self):
        self.assertEqual(start.target(self.msg(repo=".github"))[1], ".github")
        for repo in (".", "..", "-x"):
            with self.assertRaises(HostError):
                start.target(self.msg(repo=repo))
        with self.assertRaises(HostError):
            start.target(self.msg(owner=".acme"))


class TestPartSix(Base):
    def record(self):
        return start.read_record("acme-widgets-42")

    def go(self, **kw):
        return start.start_review(dict({"caller": "github", "owner": "acme", "repo": "widgets", "pr": 42, "prompt": "Review it",
                                        "folder": str(self.home / "Code" / "widgets")}, **kw))

    def test_a_plain_review_is_never_narrowed_to_the_new_commits(self):
        self.commands([str(self.reviewer), "{pr}", "--since={since}"])
        done = [{"state": "done", "head_sha": "a" * 40}]
        shim = self.home / "bin" / "gh"
        shim.parent.mkdir()
        shim.write_text("#!/bin/sh\necho %s\n" % ("b" * 40))
        shim.chmod(0o755)
        path = "%s%s%s" % (shim.parent, os.pathsep, os.environ["PATH"])
        with mock.patch.object(store, "list_reviews", return_value=done), mock.patch.dict(os.environ, {"PATH": path}):
            self.assertEqual(self.go(), {"started": True})
        self.assertNotIn("AI_PR_REVIEW_SINCE", self.record()["env"])
        self.assertFalse([a for a in self.record()["command"] if a.startswith("--since")])

    def test_new_commits_only_is_refused_when_github_cannot_be_read(self):
        with mock.patch.object(start, "since_submitted", side_effect=HostError("github", "x")):
            reply = self.go(since_review=True)
        self.assertEqual(reply, {"started": False, "reason": "github", "message": "GitHub could not be read. Try again."})
        self.assertIsNone(self.record())

    def test_a_reused_process_number_is_not_the_review(self):
        self.go()
        record = self.record()
        self.assertTrue(start.alive(record))
        self.assertFalse(start.alive(dict(record, born="Mon Jan  1 00:00:00 2001")))
        runner.stop(record["pid"], record.get("born"))

    def test_two_presses_at_once_start_one_review(self):
        real = start.running_count

        def slow():
            time.sleep(0.3)
            return real()

        replies = []
        with mock.patch.object(start, "running_count", slow):
            both = [threading.Thread(target=lambda: replies.append(self.go())) for _ in range(2)]
            [t.start() for t in both]
            [t.join() for t in both]
        self.assertEqual(sorted(r["started"] for r in replies), [False, True])

    def test_a_config_without_a_review_list_is_no_reviewer_rather_than_broken(self):
        path = self.home / ".config" / "ai-pr-review" / "commands.json"
        path.write_text(json.dumps({"answer": ["x"]}))
        self.assertEqual(start.commands(), ("missing", None))

    def test_run_folders_and_the_prompt_are_private(self):
        seen = []
        real = subprocess.Popen

        def spy(args, **kw):
            if args[-1].endswith(".prompt"):
                seen.append(stat.S_IMODE(os.stat(args[-1]).st_mode))
            return real(args, **kw)

        os.makedirs(start.folder(), mode=0o755)
        with mock.patch.object(start.subprocess, "Popen", spy):
            self.go()
        self.assertEqual(seen, [0o600])
        self.assertEqual(stat.S_IMODE(os.stat(start.folder()).st_mode), 0o700)


if __name__ == "__main__":
    unittest.main()
