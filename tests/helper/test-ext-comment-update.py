"""The helper's comment_update (helper/ops/threads.py). `gh` is a stand-in that keeps one comment in a file and logs each call."""
import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "helper"))

from ops import HostError, store, threads  # noqa: E402

MARK = "<!-- pr-review:1 review=r1 finding=f1 -->"
FAKE = """#!/usr/bin/env python3
import json, os, sys
home = os.environ["FAKE_GH"]
with open(home + "/state.json") as f:
    state = json.load(f)
fields = dict(a.split("=", 1) for a in sys.argv[1:] if "=" in a)
edit = "updatePullRequestReviewComment" in fields.get("query", "")
with open(home + "/calls", "a") as f:
    f.write("edit\\n" if edit else "read\\n")
if state.get("down"):
    sys.exit("error connecting to api.github.com")
if state.get("gone"):
    sys.exit("gh: Could not resolve to a node with the global id of 'N1'.")
if not edit and "after_first_read" in state:
    later = dict(state, body=state.pop("after_first_read"))
    with open(home + "/state.json", "w") as f:
        json.dump(later, f)
if edit:
    state["body"] = fields["body"]
    if state.get("submit_on_edit"):
        state["review"] = "COMMENTED"
    with open(home + "/state.json", "w") as f:
        json.dump(state, f)
    print("{}")
else:
    print(json.dumps({"data": {"viewer": {"login": "me"}, "node": {"body": state["body"], "author": {"login": state["author"]},
          "pullRequestReview": {"state": state["review"]},
          "pullRequest": {"number": state.get("pr", 42), "repository": {"nameWithOwner": "acme/widgets"}}}}}))
"""


class CommentUpdate(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        gh = self.home / "gh"
        gh.write_text(FAKE)
        gh.chmod(gh.stat().st_mode | stat.S_IEXEC)
        old = dict(os.environ)
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
        os.environ.update(HOME=str(self.home), FAKE_GH=str(self.home), PATH="%s:%s" % (self.home, old["PATH"]))
        os.environ.pop("XDG_DATA_HOME", None)
        self.set()

    def set(self, **changes):
        state = {"body": "old words\n\n" + MARK, "author": "me", "review": "PENDING"}
        state.update(changes)
        (self.home / "state.json").write_text(json.dumps(state))
        (self.home / "calls").write_text("")

    def body(self):
        return json.loads((self.home / "state.json").read_text())["body"]

    def edits(self):
        return (self.home / "calls").read_text().split().count("edit")

    def update(self, text="new words", seen="old words", caller="github"):
        return threads.comment_update({"caller": caller, "owner": "acme", "repo": "widgets", "pr": 42, "node_id": "N1", "text": text, "seen": seen})

    def entry(self):
        return store.read_comments(threads.file_of("acme/widgets", 42)).get("N1", {})

    def test_a_comment_of_another_pull_request_is_not_written(self):
        self.set(pr=43)
        out = self.update()
        self.assertEqual((out["updated"], out["reason"], self.edits()), (False, "elsewhere", 0))

    def test_an_edit_made_between_the_two_reads_is_not_overwritten(self):
        self.set(after_first_read="typed just now\n\n" + MARK)
        out = self.update()
        self.assertEqual((out["updated"], out["reason"], self.edits()), (False, "changed", 0))

    def test_an_open_code_block_is_closed_before_the_mark(self):
        self.update(text="look:\n```js\nx()")
        self.assertEqual(self.body(), "look:\n```js\nx()\n```\n\n" + MARK)

    def test_edits_in_place_keeps_the_mark_and_sets_ready(self):
        threads.comment_save({"caller": "github", "owner": "acme", "repo": "widgets", "pr": 42, "node_id": "N1", "note": "mine", "suggestion": "abc-1"})
        out = self.update()
        self.assertEqual((out["updated"], out["body"], out["status"]), (True, "new words", "ready"))
        self.assertNotIn("message", out)
        self.assertEqual(self.body(), "new words\n\n" + MARK)
        self.assertEqual((self.entry()["status"], self.entry()["note"]), ("ready", "mine"))
        self.assertNotIn("suggestion", self.entry())

    def test_a_second_press_sends_no_second_edit(self):
        self.assertTrue(self.update()["updated"])
        self.assertTrue(self.update()["updated"])
        self.assertEqual(self.edits(), 1)

    def test_refusals_write_nothing(self):
        for reason, changes in (("changed", {"body": "other words\n\n" + MARK}), ("submitted", {"review": "COMMENTED"}),
                                ("not-yours", {"author": "sam"}), ("gone", {"gone": True}),
                                ("newer", {"body": "old words\n\n<!-- pr-review:2 review=r1 finding=f1 -->"})):
            self.set(**changes)
            before = self.body()
            out = self.update()
            if reason == "newer":
                self.assertFalse(out["updated"])
            else:
                self.assertEqual((out["updated"], out["reason"]), (False, reason))
            self.assertEqual((self.edits(), self.body()), (0, before), reason)
            self.assertEqual(self.entry(), {})

    def test_submitted_at_the_same_moment_is_said(self):
        self.set(submit_on_edit=True)
        self.assertEqual(self.update()["message"], "Your review was submitted at the same moment, so this edit is public.")

    def test_unreachable_is_a_github_failure(self):
        self.set(down=True)
        with self.assertRaises(HostError) as caught:
            self.update()
        self.assertEqual(caught.exception.state, "github")

    def test_bad_messages(self):
        for kwargs in ({"text": "  "}, {"seen": None}, {"caller": "other"}):
            with self.assertRaises(HostError):
                self.update(**kwargs)
        self.assertEqual(self.edits(), 0)


if __name__ == "__main__":
    unittest.main()
