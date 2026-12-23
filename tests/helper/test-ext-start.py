"""The helper's start_review and cancel_review (helper/ops/start.py).

Nothing here can bill: the review command of commands.json is a stand-in script that sleeps, and HOME is a folder of the test's own."""
import json
import os
import stat
import sys
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))
sys.path.insert(0, str(HERE))

import ext_fixtures  # noqa: E402
from ops import HostError, runner, start  # noqa: E402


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
                runner.stop([record["pid"]] + runner.descendants(record["pid"]))

    def msg(self, **kw):
        return dict({"v": 2, "caller": "github", "owner": "acme", "repo": "widgets", "pr": "7", "prompt": "Review it."}, **kw)


class TestStart(Base):
    def test_a_review_starts_and_is_recorded(self):
        self.assertEqual(start.start_review(self.msg()), {"started": True})
        record = start.read_record("acme-widgets-7")
        self.assertEqual(record["command"], [str(self.reviewer), "https://github.com/acme/widgets/pull/7"])
        self.assertEqual(record["state"], "running")

    def test_why_a_review_does_not_start(self):
        start.start_review(self.msg())
        self.assertEqual(start.start_review(self.msg())["reason"], "busy-pr")
        start.start_review(self.msg(pr="8"))
        start.start_review(self.msg(pr="9"))
        self.assertEqual(start.start_review(self.msg(pr="6"))["reason"], "busy-total")
        self.assertEqual(start.start_review(self.msg(repo="other"))["reason"], "busy-total")

    def test_no_command_a_removed_one_and_no_clone(self):
        self.assertEqual(start.start_review(self.msg(repo="other"))["reason"], "no-clone")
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


if __name__ == "__main__":
    unittest.main()
