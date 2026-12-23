"""The helper's review_status (helper/ops/status.py), over run records and review files made in a folder of the test's own."""
import io
import json
import os
import sys
import time
import unittest
from unittest import mock
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))
sys.path.insert(0, str(HERE))

import ext_fixtures  # noqa: E402
import cli  # noqa: E402
import host  # noqa: E402
from ops import HostError, review_store, start, status  # noqa: E402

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

    def saved(self, name, raw=None, **more):
        folder = status.review_store().reviews_folder()
        folder.mkdir(parents=True, exist_ok=True)
        review = dict({"format": 1, "id": name, "pr": "https://github.com/acme/widgets/pull/7", "head_sha": HEAD,
                       "created_at": STARTED, "state": "done", "findings": []}, **more)
        (folder / (name + ".json")).write_text(raw if raw is not None else json.dumps(review))

    def test_a_bad_file_is_named_with_its_reason_and_the_good_one_still_shows(self):
        self.saved("good")
        self.saved("wrong", state="finished")
        self.saved("cut", raw='{"pr": "https://github.com/acme/widgets/pull/7", "id": ')
        self.saved("half", summary="\ud800")
        self.saved("deep", raw='{"pr": "https://github.com/acme/widgets/pull/7", "x": ' + "[" * 3000 + "]" * 3000 + "}")
        self.saved("other", raw='{"pr": "https://github.com/acme/widgets/pull/8", ')
        reply = self.ask()
        self.assertEqual(reply["review"]["id"], "good")
        self.assertEqual([u["file"] for u in reply["unreadable"]], ["cut.json", "deep.json", "half.json", "wrong.json"])
        self.assertTrue(all(u["reason"] for u in reply["unreadable"]))

    def test_the_runs_own_file_that_cannot_be_read_is_said(self):
        self.saved("acme-widgets-7-20261220-100000", state="finished")
        self.record()
        last = self.ask()["last"]
        self.assertEqual(last["state"], "unreadable")
        self.assertIn("acme-widgets-7-20261220-100000.json: state", last["reason"])

    def test_a_stopped_review_says_stopped_with_its_message(self):
        self.saved("one", state="stopped", message="You stopped it.")
        last = self.ask()["last"]
        self.assertEqual((last["state"], last["headline"], last["reason"]), ("stopped", "Stopped", "You stopped it."))

    def test_the_total_leaves_out_comments_already_there_and_the_why_is_as_written(self):
        def found(n, result, **more):
            return {"id": "f%d" % n, "body": "b", "comment": dict({"result": result}, **more)}
        self.saved("one", message="Done.", findings=[found(1, "added"), found(2, "already_there"), found(3, "not_added", why="line-gone")])
        reply = self.ask()
        self.assertEqual(reply["comments"], {"state": "partial", "reason": "line-gone", "added": 1, "skipped": 1, "failed": 1, "total": 2})
        self.assertEqual(reply["review"]["message"], "Done.")

    def test_keys_and_the_home_folder_are_hidden_in_what_the_command_said(self):
        self.record(exit_code=1, answer="token ghp_abcdefgh12345 in %s/x" % self.home)
        last = self.ask()["last"]
        for text in (last["answer"], last["reason"]):
            self.assertEqual(text, "token [hidden] in ~/x")

    def test_an_unfinished_review_is_never_picked_and_a_long_body_is_whole(self):
        from ops import reviews
        self.saved("_done", findings=[{"id": "f1", "body": "x" * 9000}])
        self.saved("new", state="running", created_at="2026-12-21T10:00:00Z")
        ask = {"v": 2, "caller": "github", "owner": "acme", "repo": "widgets", "pr": "7", "head": HEAD}
        self.assertEqual(reviews.list_reviews(ask)["pick"], "_done")
        self.assertEqual(len(reviews.get_review(dict(ask, review_id="_done"))["findings"][0]["body"]), 9000)

    def test_a_reply_holding_half_a_character_pair_is_still_sent(self):
        import io
        import host
        out = io.BytesIO()
        host.send(out, {"detail": "\ud800"})
        self.assertIn(b"detail", out.getvalue())

    def test_a_caller_that_may_not_ask_is_refused(self):
        with self.assertRaises(HostError):
            self.ask(caller="web page")

    def test_the_reviews_ticket_is_read(self):
        self.review()
        path = os.path.join(str(review_store().reviews_folder()), "acme-widgets-7-20261220-100000.json")
        data = json.loads(Path(path).read_text())
        data["ticket"] = {"state": "none"}
        Path(path).write_text(json.dumps(data))
        self.assertEqual(review_store().read_review(path)["ticket"], {"state": "none"})

    def test_the_helper_and_the_command_write_private_files(self):
        old = os.umask(0o022)
        self.addCleanup(os.umask, old)
        stdin = io.TextIOWrapper(io.BytesIO())
        for run in (lambda: cli.main([]), host.main):
            os.umask(0o022)
            with mock.patch.object(sys, "stdin", stdin), mock.patch.object(sys, "stdout", io.TextIOWrapper(io.BytesIO())), \
                    mock.patch.object(sys, "stderr", io.StringIO()):
                run()
            self.assertEqual(os.umask(0o022), 0o077)

    def test_an_old_run_does_not_hide_a_newer_review(self):
        self.record(name="acme-widgets-7-20261223-090000", exit_code=1, answer="it broke")
        self.saved("2026-nightly", created_at="2026-12-21T10:00:00Z")
        self.assertIsNone(self.ask()["last"])

    def test_the_runs_own_file_with_a_wrong_pr_is_not_called_unsaved(self):
        name = "acme-widgets-7-20261220-100000"
        for pr, state, words in (("https://github.com/acme/widgets/pull/12", "done", "another pull request"),
                                 ("https://github.com/acme/widgets/pull/12/files", "done", "pr "),
                                 ("https://github.com/acme/widgets/pull/7", "finished", "state")):
            self.record()
            self.saved(name, pr=pr, state=state)
            last = self.ask()["last"]
            self.assertEqual(last["state"], "unreadable", pr)
            self.assertIn(words, last["reason"])

    def test_a_pr_written_with_escaped_slashes_is_still_this_pull_request(self):
        review = {"format": 1, "id": "other", "pr": "https://github.com/acme/widgets/pull/7", "head_sha": HEAD,
                  "created_at": STARTED, "state": "finished", "findings": []}
        self.saved("other", raw=json.dumps(review).replace("/", "\\/"))
        self.assertEqual([u["file"] for u in self.ask()["unreadable"]], ["other.json"])

    def test_running_carries_the_message_and_whether_it_can_be_stopped(self):
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        self.saved("by-script", state="running", message="Reading the diff", created_at=now)
        running = self.ask()["running"]
        self.assertEqual((running["message"], running["can_stop"]), ("Reading the diff", False))
        self.record(state="running", started_at=now)
        self.assertTrue(self.ask()["running"]["can_stop"])


if __name__ == "__main__":
    unittest.main()
