"""The helper's review_status (helper/ops/status.py), over run records and review files made in a folder of the test's own."""
import json
import os
import sys
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))
sys.path.insert(0, str(HERE))

import ext_fixtures  # noqa: E402
from ops import HostError, start, status  # noqa: E402

HEAD = "a" * 40
STARTED = "2026-12-20T10:00:00Z"


class TestStatus(unittest.TestCase):
    def setUp(self):
        self.home = ext_fixtures.temp_home(self)

    def record(self, **kw):
        os.makedirs(start.folder(), exist_ok=True)
        record = dict({"name": "acme-widgets-7-20261220-100000", "state": "ended", "exit_code": 0, "answer": "",
                       "started_at": STARTED, "finished_at": STARTED, "pid": os.getpid()}, **kw)
        Path(start.record_path("acme-widgets-7")).write_text(json.dumps(record))

    def review(self, name="acme-widgets-7-20261220-100000"):
        report = {"meta": {"owner": "acme", "repo": "widgets", "pr": 7, "head_sha": HEAD},
                  "findings": [{"id": "f1", "headline": "A title", "path": "src/a.ts", "line": 3}], "verdict": {"decision": "comment"}}
        return ext_fixtures.put(self.home, report, name, adds={"findings": {"f1": {"result": "added"}}})

    def ask(self, **kw):
        return status.review_status(dict({"v": 2, "caller": "github", "owner": "acme", "repo": "widgets", "pr": "7"}, **kw))

    def test_nothing_has_run(self):
        reply = self.ask()
        self.assertEqual((reply["running"], reply["last"], reply["review"], reply["commands"]), (None, None, None, "missing"))

    def test_a_running_review(self):
        self.record(state="running", started_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
        reply = self.ask()
        self.assertIsNotNone(reply["running"])
        self.assertEqual(reply["limits"]["running"], 1)

    def test_a_finished_review_and_the_comments_it_added(self):
        name = self.review()
        reply = self.ask(head=HEAD)
        self.assertEqual((reply["review"]["id"], reply["review"]["matches_head"], reply["review"]["decision"]), (name, True, "Comment"))
        self.assertEqual((reply["comments"]["state"], reply["comments"]["added"]), ("done", 1))
        self.assertIsNone(reply["last"])

    def test_how_a_run_ended(self):
        for extra, state in (({"state": "cancelled"}, "cancelled"), ({"state": "timeout"}, "failed"), ({}, "no_review"),
                             ({"exit_code": 1, "answer": "one\nit broke"}, "failed")):
            self.record(**extra)
            self.assertEqual(self.ask()["last"]["state"], state, extra)
        self.assertEqual(self.ask()["last"]["reason"], "it broke")

    def test_a_caller_that_may_not_ask_is_refused(self):
        with self.assertRaises(HostError):
            self.ask(caller="web page")


if __name__ == "__main__":
    unittest.main()
