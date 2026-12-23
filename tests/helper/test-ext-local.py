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
    def test_a_message_with_no_caller_or_a_wrong_one_is_refused(self):
        for caller in (None, "", "page", "GitHub"):
            self.assertEqual(self.state(local.open_editor, self.msg(caller=caller, path="a.ts")), "not-allowed", caller)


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

    def test_no_local_clone_names_the_chosen_code_folder(self):
        self.edit(lambda d: d.update(pr="https://github.com/vitejs/other/pull/1"))
        with self.assertRaises(HostError) as got:
            local.open_editor(self.msg(path="src/a.ts", code_folder="~/Projects"))
        self.assertEqual(got.exception.detail, "No local clone of vitejs/other was found under ~/Projects.")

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
