"""The helper's github_info (helper/ops/github.py). `gh` is a stand-in script first on PATH, so GitHub is never reached."""
import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))

from ops import HostError, github, start  # noqa: E402

HEAD = "d" * 40


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.calls = self.root / "calls.txt"
        old = os.environ.copy()
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
        os.environ["PATH"] = str(self.bin) + os.pathsep + "/usr/bin" + os.pathsep + "/bin"
        old_extra = start.EXTRA_PATH
        start.EXTRA_PATH = ()
        self.addCleanup(lambda: setattr(start, "EXTRA_PATH", old_extra))

    def gh(self, login="reviewer", state="OPEN", author="someone", head=HEAD, fail=""):
        view = json.dumps({"state": state, "author": {"login": author}, "headRefOid": head})
        body = ('echo "$@" >> "%s"\n' % self.calls) + (
            'echo "%s" >&2\nexit 1\n' % fail if fail else
            'case "$1" in\n  api) echo "%s";;\n  pr) echo \'%s\';;\nesac\n' % (login, view))
        path = self.bin / "gh"
        path.write_text("#!/bin/sh\n" + body)
        path.chmod(path.stat().st_mode | stat.S_IEXEC)

    def ask(self, **kw):
        return github.github_info(dict({"v": 2, "caller": "github", "owner": "acme", "repo": "widgets", "pr": "7"}, **kw))


class TestGithubInfo(Base):
    def test_an_open_pull_request_by_someone_else(self):
        self.gh()
        self.assertEqual(self.ask(), {"login": "reviewer", "state": "OPEN", "author": "someone", "head": HEAD, "own": False, "unavailable": ""})
        self.assertIn("pr view 7 --repo acme/widgets --json state,author,headRefOid", self.calls.read_text())

    def test_it_knows_the_pull_request_is_the_signed_in_users_own_whatever_the_case(self):
        self.gh(login="Reviewer", author="reviewer")
        self.assertTrue(self.ask()["own"])

    def test_merged_and_closed_are_told_apart(self):
        for state in ("MERGED", "CLOSED"):
            self.gh(state=state)
            self.assertEqual(self.ask()["state"], state)

    def test_an_unknown_state_or_a_bad_head_is_left_empty(self):
        self.gh(state="WEIRD", head="nothex")
        reply = self.ask()
        self.assertEqual((reply["state"], reply["head"]), ("", ""))

    def test_a_login_that_is_not_a_login_is_dropped(self):
        self.gh(login="<script>alert(1)</script>")
        self.assertEqual(self.ask()["login"], "")

    def test_gh_missing_is_a_normal_reply_with_the_reason(self):
        os.environ["PATH"] = str(self.bin)   # empty here; /usr/bin holds a real gh on Linux
        reply = self.ask()
        self.assertEqual((reply["login"], reply["state"]), ("", ""))
        self.assertIn("gh is not installed", reply["unavailable"])

    def test_gh_signed_out_is_a_normal_reply_with_gh_own_line(self):
        self.gh(fail="You are not logged into any GitHub hosts. Run gh auth login.")
        reply = self.ask()
        self.assertEqual(reply["state"], "")
        self.assertIn("not logged into", reply["unavailable"])

    def test_only_a_github_tab_or_the_extension_may_ask(self):
        self.gh()
        for caller in (None, "web"):
            with self.assertRaises(HostError) as caught:
                self.ask(caller=caller)
            self.assertEqual(caught.exception.state, "not-allowed")
        self.assertEqual(self.ask(caller="extension")["login"], "reviewer")

    def test_a_bad_pull_request_is_refused_before_gh_runs(self):
        self.gh()
        for bad in ({"owner": "a/b"}, {"pr": "x"}, {"repo": ""}):
            with self.assertRaises(HostError):
                self.ask(**bad)
        self.assertFalse(self.calls.exists())


if __name__ == "__main__":
    unittest.main()
