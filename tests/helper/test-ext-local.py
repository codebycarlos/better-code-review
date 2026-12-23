"""The helper's local requests (helper/ops/local.py): note, prompt_text and open_editor. No GitHub, no network."""
import json
import os
import stat
import subprocess
import sys
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPTS = HERE.parent.parent / "helper"
sys.path.insert(0, str(SCRIPTS))
sys.path.insert(0, str(HERE))

import ext_fixtures  # noqa: E402
from ops import HostError, local  # noqa: E402

FIXTURE = HERE.parent / "fixtures" / "extension" / "runs"
REVIEW = "vite-18185-review"


class Base(unittest.TestCase):
    def setUp(self):
        self.home = ext_fixtures.temp_home(self)
        self.root = root = self.home.parent
        ext_fixtures.put_run(self.home, FIXTURE / REVIEW)
        self.path = ext_fixtures.reviews_folder(self.home) / (REVIEW + ".json")
        self.notes = self.home / ".local/share/ai-pr-review/comments"
        self.flags = ext_fixtures.state_folder(self.home) / "notes" / (REVIEW + ".json")
        (self.home / "Code").mkdir()
        self.bin = root / "bin"
        self.bin.mkdir()
        self.log = root / "editor.log"
        stub = self.bin / "code"
        stub.write_text("#!/bin/sh\nprintf '%%s\\n' \"$@\" > %s\n" % self.log)
        stub.chmod(stub.stat().st_mode | stat.S_IEXEC)
        os.environ["PATH"] = str(self.bin) + os.pathsep + os.environ["PATH"]

    def msg(self, **kw):
        return dict({"v": 2, "caller": "github", "review_id": REVIEW, "editor": "code"}, **kw)

    def state(self, fn, msg):
        with self.assertRaises(HostError) as got:
            fn(msg)
        return got.exception.state

    def clone(self, at, branch="main"):
        folder = self.home / "Code" / at
        (folder / "src").mkdir(parents=True)
        (folder / "src" / "a.ts").write_text("x\n")
        env = dict(os.environ, GIT_CONFIG_GLOBAL="/dev/null", GIT_CONFIG_SYSTEM="/dev/null")
        for args in (["init", "-q", "-b", branch], ["remote", "add", "origin", "git@github.com:vitejs/vite.git"]):
            subprocess.run(["git", "-C", str(folder)] + args, check=True, capture_output=True, env=env)
        return folder

    def edit(self, change):
        data = json.loads(self.path.read_text())
        change(data)
        self.path.write_text(json.dumps(data))

    def wait_log(self):
        for _ in range(100):
            if self.log.exists() and self.log.read_text():
                return self.log.read_text().split("\n")[:-1]
            time.sleep(0.05)
        self.fail("the editor was not started")


class Callers(Base):
    def test_every_request_names_who_may_call_it(self):
        self.assertEqual(set(local.CALLERS), set(local.OPS))

    def test_a_message_with_no_caller_or_a_wrong_one_is_refused(self):
        for who in (None, "", "web page"):
            msg = self.msg(finding_id="f1")
            msg.pop("caller")
            if who is not None:
                msg["caller"] = who
            for op in local.OPS.values():
                self.assertEqual(self.state(op, msg), "not-allowed")

    def test_the_extensions_own_pages_may_call(self):
        self.assertEqual(local.note(self.msg(caller="extension", finding_id="f1"))["note"], "")


class Note(Base):
    def test_a_finding_with_no_note_reads_empty(self):
        self.assertEqual(local.note(self.msg(finding_id="f1")), {"finding_id": "f1", "note": ""})

    def saved(self):
        """The note of each finding, from the pull request's comment file."""
        mark = "finding:%s/" % REVIEW
        entries = json.loads(next(self.notes.glob("*.json")).read_text())["comments"]
        return {k[len(mark):]: v["note"] for k, v in entries.items() if k.startswith(mark)}

    def test_a_note_is_saved_in_the_comment_file_and_read_back(self):
        before = self.path.read_bytes()
        self.assertEqual(local.note(self.msg(finding_id="f1", text="Ask Sam first."))["note"], "Ask Sam first.")
        self.assertEqual(self.saved(), {"f1": "Ask Sam first."})
        self.assertEqual(local.note(self.msg(finding_id="f1"))["note"], "Ask Sam first.")
        self.assertEqual(self.path.read_bytes(), before, "the review file is never rewritten")

    def test_a_second_note_keeps_the_first_and_the_archived_flag(self):
        local.note(self.msg(finding_id="f1", text="one"))
        self.flags.parent.mkdir(parents=True, exist_ok=True)
        self.flags.write_text(json.dumps({"archived": True}))
        local.note(self.msg(finding_id="f2", text="two"))
        self.assertEqual(self.saved(), {"f1": "one", "f2": "two"})
        self.assertTrue(json.loads(self.flags.read_text())["archived"])

    def test_empty_text_removes_the_note(self):
        local.note(self.msg(finding_id="f1", text="one"))
        self.assertEqual(local.note(self.msg(finding_id="f1", text="  "))["note"], "")
        self.assertEqual(local.note(self.msg(finding_id="f1"))["note"], "")

    def test_bad_input_is_refused(self):
        self.assertEqual(self.state(local.note, self.msg(finding_id="nope", text="x")), "finding-missing")
        self.assertEqual(self.state(local.note, self.msg(finding_id="a b", text="x")), "bad-message")
        self.assertEqual(self.state(local.note, self.msg(finding_id="f1", text=5)), "bad-message")
        self.assertEqual(self.state(local.note, self.msg(finding_id="f1", text="x" * 4001)), "bad-message")
        self.assertEqual(self.state(local.note, self.msg(review_id="../x", finding_id="f1")), "review-missing")
        self.assertFalse(self.notes.exists() and list(self.notes.glob("*.json")))


class Prompt(Base):
    PLACE = "packages/vite/src/node/plugins/asset.ts"

    def test_it_names_the_place_first_then_the_comment_the_rule_and_the_note(self):
        local.note(self.msg(finding_id="f1", text="Sam owns this file."))
        text = local.prompt_text(self.msg(finding_id="f1"))["text"]
        self.assertEqual(text, "\n".join([
            "Address this review finding in %s:30" % self.PLACE, "",
            "Check the result before using it.", "", "A `null` here would throw two lines down.", "",
            "Team convention: Name the function after what it returns", "",
            "My note for you:", "Sam owns this file.", "",
            "Do not change anything else.", ""]))

    def test_a_range_on_the_old_side_names_both_lines(self):
        self.edit(lambda d: d["findings"][0].update(start_line=28, side="LEFT"))
        text = local.prompt_text(self.msg(finding_id="f1"))["text"]
        self.assertTrue(text.startswith("Address this review finding in %s:28-30\nIt is about the old version of the file.\n" % self.PLACE), text)

    def test_a_finding_with_no_written_rule_names_none(self):
        def change(data):
            data["findings"][0].pop("convention")
            data["findings"][0]["body"] = "Not checked."
        self.edit(change)
        text = local.prompt_text(self.msg(finding_id="f1"))["text"]
        self.assertEqual(text, "Address this review finding in %s:30\n\nNot checked.\n\nDo not change anything else.\n" % self.PLACE)

    def test_the_marker_and_a_missing_note_stay_out(self):
        self.edit(lambda d: d["findings"][0].update(body="Text.\n\n```suggestion\nfixed();\n```\n"))
        text = local.prompt_text(self.msg(finding_id="f1"))["text"]
        self.assertNotIn("pr-review:", text)
        self.assertNotIn("My note", text)
        self.assertIn("Suggested change:\n```\nfixed();\n```", text)

    def test_an_unknown_finding_is_refused(self):
        self.assertEqual(self.state(local.prompt_text, self.msg(finding_id="zz")), "finding-missing")


class Editor(Base):
    """A review names no checkout: the clone of its repository under ~/Code is used."""

    def setUp(self):
        Base.setUp(self)
        self.folder = self.clone("wrap/vite")
        (self.folder.parent / "secret.txt").write_text("no\n")

    def test_a_file_in_the_clone_opens_at_its_line_with_no_shell(self):
        got = local.open_editor(self.msg(path="src/a.ts", line=3))
        self.assertEqual(got, {"opened": "src/a.ts"})
        self.assertEqual(self.wait_log(), ["-g", "%s:3" % (self.folder / "src" / "a.ts")])

    def test_a_path_that_climbs_out_or_points_elsewhere_is_refused(self):
        os.symlink(self.folder.parent / "secret.txt", self.folder / "src" / "link.ts")
        for given in ("../secret.txt", str(self.folder.parent / "secret.txt"), "src/link.ts", "/etc/hosts"):
            self.assertEqual(self.state(local.open_editor, self.msg(path=given, line=1)), "outside-checkout", given)
        self.assertFalse(self.log.exists())

    def test_a_missing_file_and_a_bad_line_and_a_bad_path_are_refused(self):
        self.assertEqual(self.state(local.open_editor, self.msg(path="src/none.ts")), "no-file")
        self.assertEqual(self.state(local.open_editor, self.msg(path="src/a.ts", line=0)), "bad-message")
        self.assertEqual(self.state(local.open_editor, self.msg(path="src/a.ts", line="3")), "bad-message")
        self.assertEqual(self.state(local.open_editor, self.msg(path="a\0b")), "bad-message")

    def test_no_local_clone_says_which_clone_is_missing(self):
        self.edit(lambda d: d.update(pr="https://github.com/vitejs/other/pull/1"))
        with self.assertRaises(HostError) as got:
            local.open_editor(self.msg(path="src/a.ts"))
        self.assertEqual((got.exception.state, got.exception.detail), ("no-checkout", "No local clone of vitejs/other was found under ~/Code."))
        self.assertFalse(self.log.exists())

    def test_an_editor_with_arguments_or_a_path_is_refused(self):
        for editor in ("code --wait; rm -rf /", "/bin/rm", ["code"], "no-such-editor"):
            self.assertEqual(self.state(local.open_editor, self.msg(path="src/a.ts", editor=editor)), "editor-missing", editor)
        self.assertFalse(self.log.exists())


if __name__ == "__main__":
    unittest.main()
