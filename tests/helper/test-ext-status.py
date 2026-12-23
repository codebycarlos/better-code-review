"""The helper's review_status (helper/ops/status.py): stage from the working folder's markers and files, how a start ended,
which saved review is current, the preset and the estimate. No gh, no model: a process that only sleeps stands in for a running review."""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))

from ops import HostError, start, status  # noqa: E402

HEAD = "a" * 40
OLD_HEAD = "b" * 40


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.state, self.runs, self.reviews = root / "state", root / "runs", root / "reviews"
        for folder in (self.state, self.runs, self.reviews):
            folder.mkdir()
        old = os.environ.copy()
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
        os.environ.update(PR_REVIEW_WORK_DIR=str(self.state), REVIEW_RUNS_DIR=str(self.runs), REVIEW_SETTINGS_FILE=str(root / "none.json"))
        os.environ.pop("REVIEW_SETTINGS_FORCED", None)
        self.sleepers = []
        self.addCleanup(self.stop_sleepers)

    def stop_sleepers(self):
        for proc in self.sleepers:
            proc.kill()
            proc.wait()

    def msg(self, **kw):
        return dict({"v": 2, "caller": "github", "owner": "acme", "repo": "widgets", "pr": "7"}, **kw)

    def running_record(self, pr="7", **extra):
        proc = subprocess.Popen(["sleep", "30"], start_new_session=True)
        self.sleepers.append(proc)
        record = dict({"owner": "acme", "repo": "widgets", "pr": pr, "pid": proc.pid, "pgid": os.getpgid(proc.pid), "started_at": start.now(),
                       "started_epoch": time.time(), "log": str(self.state / "extension" / ("acme-widgets-%s.log" % pr)), "cancelled": False}, **extra)
        (self.state / "extension").mkdir(exist_ok=True)
        start.write_record("acme-widgets-%s" % pr, record)
        return record

    def finished_record(self, pr="7", **extra):
        proc = subprocess.Popen(["true"], start_new_session=True)
        proc.wait()
        record = dict({"owner": "acme", "repo": "widgets", "pr": pr, "pid": proc.pid, "pgid": proc.pid, "started_at": "2026-12-20T10:00:00Z",
                       "started_epoch": time.time() - 100, "log": str(self.state / "extension" / ("acme-widgets-%s.log" % pr)), "cancelled": False}, **extra)
        (self.state / "extension").mkdir(exist_ok=True)
        start.write_record("acme-widgets-%s" % pr, record)
        return record

    def working_folder(self):
        path = self.runs / "acme-widgets-7-20261220-101500"
        (path / "steps").mkdir(parents=True)
        (path / "briefs").mkdir()
        return path

    def save_review(self, name, head, created, findings=3, ledger=None):
        report = {"review_key": "acme/widgets#7@" + head[:8], "meta": {"owner": "acme", "repo": "widgets", "pr": 7, "head_sha": head},
                  "verdict": {"decision": "Request changes", "counts": {}}, "findings": [{"id": "f%d" % i, "tier": "fix", "path": "a.ts", "line": 3} for i in range(findings)]}
        if ledger:
            report["ledger"] = ledger
        folder = self.reviews / name
        folder.mkdir()
        (folder / "report.json").write_text(json.dumps(report))
        (folder / "start.json").write_text(json.dumps({"repo": "acme/widgets", "pr": "7"}))
        stamp = time.mktime(time.strptime(created, "%Y-%m-%dT%H:%M:%SZ")) - time.timezone
        os.utime(folder / "start.json", (stamp, stamp))
        os.environ["REVIEW_RUNS_DIR"] = str(self.reviews)


class TestWhatIsRunning(Base):
    def test_nothing_started_and_no_review(self):
        reply = status.review_status(self.msg())
        self.assertEqual((reply["running"], reply["last"], reply["review"]), (None, None, None))
        self.assertEqual(reply["preset"], "standard")
        self.assertEqual(reply["estimate"], {"percent": None})
        self.assertEqual(reply["limits"], {"running": 0, "max": 3})

    def test_the_stage_follows_the_markers_and_the_files_the_steps_leave(self):
        self.running_record()
        stage = lambda: status.review_status(self.msg())["running"]
        self.assertEqual(stage()["stage"], "starting")
        folder = self.working_folder()
        self.assertEqual(stage()["stage_key"], "starting")
        (folder / "steps" / "prereqs.served").write_text("x")
        self.assertEqual(stage()["stage"], "reading the pull request")
        (folder / "steps" / "pipeline.served").write_text("x")
        results = [folder / "briefs" / ("results-whole-pass-%d.json" % n) for n in range(1, 6)]
        (folder / "briefs" / "briefs.json").write_text(json.dumps([{"results": str(r)} for r in results]))
        self.assertEqual(stage()["stage"], "reviewers reading (0 of 5 done)")
        results[0].write_text("[]")
        results[1].write_text("[]")
        self.assertEqual((stage()["stage"], stage()["done"], stage()["of"]), ("reviewers reading (2 of 5 done)", 2, 5))
        (folder / "kept.json").write_text("[]")
        self.assertEqual(stage()["stage"], "checking the findings")
        (folder / "pool.json").write_text("[]")
        self.assertEqual(stage()["stage"], "writing the comments")
        (folder / "writer.json").write_text("{}")
        self.assertEqual(stage()["stage"], "adding the comments")

    def test_a_results_path_outside_the_working_folder_is_not_counted(self):
        self.running_record()
        folder = self.working_folder()
        outside = Path(self.tmp.name) / "elsewhere.json"
        outside.write_text("[]")
        (folder / "briefs" / "briefs.json").write_text(json.dumps([{"results": str(outside)}, {"results": 5}, "x"]))
        self.assertEqual(status.review_status(self.msg())["running"]["stage"], "reviewers reading (0 of 2 done)")

    def test_the_working_folder_of_another_pull_request_or_an_earlier_start_is_not_read(self):
        self.running_record()
        other = self.runs / "acme-widgets-8-20261220-101500"
        (other / "steps").mkdir(parents=True)
        (other / "kept.json").write_text("[]")
        older = self.runs / "acme-widgets-7-20250101-000000"
        older.mkdir()
        (older / "writer.json").write_text("{}")
        os.utime(older, (1.6e9, 1.6e9))
        self.assertEqual(status.review_status(self.msg())["running"]["stage"], "starting")

    def test_a_review_that_runs_and_one_that_ended_are_told_apart(self):
        self.running_record()
        self.assertIsNotNone(status.review_status(self.msg())["running"])
        self.assertEqual(status.review_status(self.msg())["limits"]["running"], 1)
        self.assertIsNone(status.review_status(self.msg(pr="9"))["running"])


class TestHowItEnded(Base):
    def test_failed_with_the_reason_pr_review_run_wrote(self):
        record = self.finished_record()
        (self.runs / "background").mkdir()
        path = self.runs / "background" / "acme-widgets-7.status.json"
        path.write_text(json.dumps({"state": "failed", "reason": "the session exited with code 1"}))
        os.utime(path, (record["started_epoch"] + 5, record["started_epoch"] + 5))
        last = status.review_status(self.msg())["last"]
        self.assertEqual((last["state"], last["reason"]), ("failed", "the session exited with code 1"))

    def test_a_status_file_from_before_this_start_is_ignored_and_the_log_gives_the_reason(self):
        record = self.finished_record()
        (self.runs / "background").mkdir()
        path = self.runs / "background" / "acme-widgets-7.status.json"
        path.write_text(json.dumps({"state": "failed", "reason": "an older failure"}))
        os.utime(path, (record["started_epoch"] - 3600, record["started_epoch"] - 3600))
        Path(record["log"]).write_text("Reading 1 PR from GitHub.\nSkipped acme/widgets#7: the PR is merged.\n")
        last = status.review_status(self.msg())["last"]
        self.assertEqual(last["state"], "failed")
        self.assertEqual(last["reason"], "Skipped acme/widgets#7: the PR is merged.")
        self.assertEqual(last["log_tail"][-1], "Skipped acme/widgets#7: the PR is merged.")

    def test_failed_with_no_log_and_no_status_file_still_says_something(self):
        self.finished_record()
        last = status.review_status(self.msg())["last"]
        self.assertEqual((last["state"], last["reason"]), ("failed", "The review ended early."))

    def test_cancelled(self):
        self.finished_record(cancelled=True, finished_at="2026-12-20T10:01:00Z")
        last = status.review_status(self.msg())["last"]
        self.assertEqual((last["state"], last["reason"], last["log_tail"]), ("cancelled", "", []))

    def test_done_when_a_review_was_saved_after_the_start(self):
        self.finished_record()
        self.save_review("rev-new", HEAD, "2026-12-20T10:30:00Z")
        reply = status.review_status(self.msg(head=HEAD))
        self.assertEqual(reply["last"]["state"], "done")
        self.assertEqual(reply["review"]["id"], "rev-new")

    def test_the_log_tail_is_short_and_each_line_is_cut(self):
        self.finished_record()
        (self.state / "extension").mkdir(exist_ok=True)
        Path(start.read_record("acme-widgets-7")["log"]).write_text("\n".join("line %d %s" % (i, "x" * 400) for i in range(60)))
        tail = status.review_status(self.msg())["last"]["log_tail"]
        self.assertEqual(len(tail), 20)
        self.assertTrue(all(len(line) <= 200 for line in tail))


class TestWhichReview(Base):
    def test_the_review_for_the_pages_head_wins_over_a_newer_one_for_another_head(self):
        self.save_review("rev-old", OLD_HEAD, "2026-12-19T10:00:00Z")
        self.save_review("rev-new", HEAD, "2026-12-20T10:00:00Z")
        reply = status.review_status(self.msg(head=OLD_HEAD))
        self.assertEqual((reply["review"]["id"], reply["review"]["matches_head"]), ("rev-old", True))
        reply = status.review_status(self.msg(head="c" * 40))
        self.assertEqual((reply["review"]["id"], reply["review"]["matches_head"]), ("rev-new", False))
        reply = status.review_status(self.msg())
        self.assertEqual((reply["review"]["id"], reply["review"]["matches_head"]), ("rev-new", None))

    def test_detail_adds_the_decision_and_the_rules_checked(self):
        self.save_review("rev-new", HEAD, "2026-12-20T10:00:00Z", ledger={"ran": True, "rules": 41, "ok": 38, "violated": 3, "files": []})
        plain = status.review_status(self.msg(head=HEAD))["review"]
        self.assertNotIn("decision", plain)
        detail = status.review_status(self.msg(head=HEAD, detail=True))["review"]
        self.assertEqual((detail["decision"], detail["rules"], detail["findings"]), ("Request changes", 41, 3))


class TestWhatTheConfirmationShows(Base):
    def test_the_preset_name_comes_from_the_setting(self):
        os.environ["REVIEW_PIPELINE"] = "hardcore"
        self.assertEqual(status.review_status(self.msg())["preset"], "hardcore")
        os.environ["REVIEW_PIPELINE"] = '[["a"],["b"]]'
        self.assertEqual(status.review_status(self.msg())["preset"], "custom")

    def test_the_estimate_is_read_when_a_measure_was_saved_and_null_otherwise(self):
        (self.state / "estimate.json").write_text(json.dumps({"weekly_percent": 3.04}))
        self.assertEqual(status.review_status(self.msg())["estimate"], {"percent": 3.0})
        for bad in ({"weekly_percent": "3"}, {"weekly_percent": -1}, {"weekly_percent": True}, {"weekly_percent": 5000}, [], "x"):
            (self.state / "estimate.json").write_text(json.dumps(bad))
            self.assertEqual(status.review_status(self.msg())["estimate"], {"percent": None}, bad)

    def test_only_a_github_tab_or_the_extension_may_ask(self):
        for caller in (None, "web"):
            with self.assertRaises(HostError) as caught:
                status.review_status(self.msg(caller=caller))
            self.assertEqual(caught.exception.state, "not-allowed")
        self.assertIn("review", status.review_status(self.msg(caller="extension")))

    def test_a_bad_pull_request_is_refused(self):
        with self.assertRaises(HostError) as caught:
            status.review_status(self.msg(pr="x"))
        self.assertEqual(caught.exception.state, "bad-message")


if __name__ == "__main__":
    unittest.main()
