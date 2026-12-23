"""The helper's start_review and cancel_review (helper/ops/start.py).

Nothing here can bill. `claude` and `pr-review` are stand-in scripts in a folder first on PATH, and `gh` is a stand-in too, so no review
session, no model and no GitHub is reached. One test runs the plugin's own bin/pr-review against those stand-ins to prove the command line."""
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))

from ops import HostError, start  # noqa: E402


def script(path, text):
    path.write_text("#!/bin/sh\n" + text)
    path.chmod(path.stat().st_mode | stat.S_IEXEC)


def temporary_home(case, root, repo):
    """HOME is a folder of the test's own, with a local clone of `repo` under Code."""
    old = os.environ.copy()
    case.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
    os.environ["HOME"] = str(root)
    clone = Path(root) / "Code" / repo.split("/")[1]
    (clone / ".git").mkdir(parents=True)
    (clone / ".git" / "config").write_text('[remote "origin"]\n\turl = git@github.com:%s.git\n' % repo)
    (clone / ".git" / "HEAD").write_text("ref: refs/heads/main\n")


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        temporary_home(self, root, "acme/widgets")
        self.bin = root / "bin"
        self.bin.mkdir()
        self.state = root / "state"
        self.runs = root / "runs"
        self.calls = root / "calls.txt"
        self.state.mkdir()
        self.runs.mkdir()
        script(self.bin / "claude", 'echo "claude $@" >> "%s"\nexit 0\n' % self.calls)
        script(self.bin / "pr-review", 'echo "$@" >> "%s"\nsleep 30 &\nwait\n' % self.calls)
        old = os.environ.copy()
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
        os.environ.update(PR_REVIEW_WORK_DIR=str(self.state), REVIEW_RUNS_DIR=str(self.runs), REVIEW_SETTINGS_FILE=str(root / "none.json"),
                          PATH=str(self.bin) + os.pathsep + "/usr/bin" + os.pathsep + "/bin")
        os.environ.pop("REVIEW_SETTINGS_FORCED", None)
        old_extra = start.EXTRA_PATH
        start.EXTRA_PATH = ()
        self.addCleanup(lambda: setattr(start, "EXTRA_PATH", old_extra))
        self.addCleanup(self.stop_all)

    def stop_all(self):
        for _, record in start.records():
            if start.alive(record):
                start.stop_group(record["pid"], record["pgid"])

    def msg(self, pr="7", **kw):
        return dict({"v": 2, "caller": "github", "owner": "acme", "repo": "widgets", "pr": pr}, **kw)

    def wait_for(self, check, seconds=10):
        end = time.time() + seconds
        while time.time() < end:
            if check():
                return True
            time.sleep(0.05)
        return check()


class TestStart(Base):
    def test_it_starts_the_command_detached_with_the_pull_request_and_no_question(self):
        reply = start.start_review(self.msg())
        self.assertTrue(reply["started"])
        self.assertTrue(self.wait_for(lambda: self.calls.is_file() and "run acme/widgets#7 --yes --allow-closed" in self.calls.read_text()))
        record = start.read_record("acme-widgets-7")
        self.assertEqual(record["pid"], reply["pid"])
        self.assertNotEqual(record["pgid"], os.getpgid(0), "the review has a process group of its own")
        self.assertEqual(Path(record["log"]).parent, self.state / "extension")
        self.assertTrue(start.alive(record))

    def test_the_log_holds_what_the_command_printed(self):
        script(self.bin / "pr-review", 'echo "Skipped acme/widgets#7: the PR is merged."\n')
        start.start_review(self.msg())
        log = Path(start.read_record("acme-widgets-7")["log"])
        self.assertTrue(self.wait_for(lambda: "the PR is merged" in log.read_text()))

    def test_a_second_review_of_the_same_pull_request_is_refused(self):
        self.assertTrue(start.start_review(self.msg())["started"])
        again = start.start_review(self.msg())
        self.assertEqual((again["started"], again["reason"]), (False, "busy-pr"))
        self.assertTrue(start.start_review(self.msg(pr="8"))["started"], "another pull request is fine")

    def test_a_fourth_review_at_once_is_refused_and_a_finished_one_frees_a_place(self):
        for number in ("1", "2", "3"):
            self.assertTrue(start.start_review(self.msg(pr=number))["started"])
        fourth = start.start_review(self.msg(pr="4"))
        self.assertEqual((fourth["started"], fourth["reason"], fourth["limit"]), (False, "busy-total", 3))
        first = start.read_record("acme-widgets-1")
        start.stop_group(first["pid"], first["pgid"])
        self.assertTrue(start.start_review(self.msg(pr="4"))["started"])

    def test_no_claude_means_nothing_starts(self):
        (self.bin / "claude").unlink()
        reply = start.start_review(self.msg())
        self.assertEqual((reply["started"], reply["reason"]), (False, "no-claude"))
        self.assertEqual(start.records(), [])

    def test_without_pr_review_on_path_the_plugin_own_command_is_used(self):
        (self.bin / "pr-review").unlink()
        self.assertEqual(start.command(os.environ["PATH"]), [sys.executable, str(HERE.parent / "bin" / "pr-review")])

    def test_only_a_github_tab_or_the_extension_may_start_or_cancel(self):
        for op in (start.start_review, start.cancel_review):
            for caller in (None, "web", "other"):
                with self.assertRaises(HostError) as caught:
                    op(self.msg(caller=caller))
                self.assertEqual(caught.exception.state, "not-allowed")
        self.assertTrue(start.start_review(self.msg(caller="extension"))["started"])

    def test_a_bad_pull_request_is_refused_before_anything_starts(self):
        for bad in ({"owner": "../x"}, {"repo": "a b"}, {"pr": "0"}, {"pr": "1; rm -rf /"}, {"pr": ""}, {"owner": ""}):
            with self.assertRaises(HostError) as caught:
                start.start_review(self.msg(**bad))
            self.assertEqual(caught.exception.state, "bad-message", bad)
        self.assertEqual(start.records(), [])


class TestCancel(Base):
    def folder(self, name, age=0):
        path = self.runs / name
        (path / "steps").mkdir(parents=True)
        (path / "steps" / "prereqs.served").write_text("x")
        os.utime(path, (time.time() - age, time.time() - age))
        return path

    def test_cancel_stops_the_whole_process_group_and_keeps_the_working_folders(self):
        script(self.bin / "pr-review", 'echo $$ > "%s/pid"\nsleep 60 &\necho $! > "%s/child"\nwait\n' % (self.tmp.name, self.tmp.name))
        start.start_review(self.msg())
        self.assertTrue(self.wait_for(lambda: (Path(self.tmp.name) / "child").is_file()))
        child = int((Path(self.tmp.name) / "child").read_text())
        mine = self.folder("acme-widgets-7-20261220-101500")
        other = self.folder("acme-widgets-8-20261220-101500")
        old = self.folder("acme-widgets-7-20250101-000000", age=86400 * 30)
        self.assertEqual(start.cancel_review(self.msg()), {"cancelled": True})
        self.assertTrue(mine.exists(), "its working folder is kept")
        self.assertTrue(other.exists(), "another pull request's is kept")
        self.assertTrue(old.exists(), "a folder from before this start is kept")
        record = start.read_record("acme-widgets-7")
        self.assertTrue(record["cancelled"])
        self.assertFalse(start.alive(record))
        self.assertTrue(self.wait_for(lambda: not self.exists(child)), "the child process is gone too")

    def exists(self, pid):
        try:
            os.kill(pid, 0)
        except OSError:
            return False
        return True

    def test_cancel_with_nothing_running_does_nothing(self):
        self.assertEqual(start.cancel_review(self.msg()), {"cancelled": False})

    def test_a_cancelled_review_no_longer_counts_against_the_limit(self):
        for number in ("1", "2", "3"):
            start.start_review(self.msg(pr=number))
        start.cancel_review(self.msg(pr="1"))
        self.assertTrue(start.start_review(self.msg(pr="1"))["started"])

    def test_a_link_in_the_runs_folder_is_never_removed(self):
        start.start_review(self.msg())
        outside = Path(self.tmp.name) / "precious"
        outside.mkdir()
        (outside / "keep.txt").write_text("keep")
        (self.runs / "acme-widgets-7-20261220-101500").symlink_to(outside, target_is_directory=True)
        start.cancel_review(self.msg())
        self.assertTrue((outside / "keep.txt").is_file())


class TestTheRealCommand(Base):
    def test_bin_pr_review_run_starts_one_claude_session_with_the_stand_ins(self):
        (self.bin / "pr-review").unlink()
        script(self.bin / "gh", 'echo \'{"state":"OPEN","title":"A title","headRefOid":"%s"}\'\n' % ("a" * 40))
        reply = start.start_review(self.msg())
        self.assertTrue(reply["started"])
        record = start.read_record("acme-widgets-7")
        self.assertTrue(self.wait_for(lambda: not start.alive(start.read_record("acme-widgets-7"))), "the command finishes")
        text = self.calls.read_text()
        self.assertIn("claude -p Use the review-pull-requests skill to review https://github.com/acme/widgets/pull/7", text)
        self.assertEqual(len([line for line in text.splitlines() if line.startswith("claude ")]), 1)
        log = Path(record["log"]).read_text()
        self.assertIn("--yes was passed, so no question is asked", log)


if __name__ == "__main__":
    unittest.main()
