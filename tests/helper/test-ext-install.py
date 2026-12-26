"""./install: uninstall, backup and the check for a running review. Always a temporary home folder."""
import contextlib
import importlib.machinery
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]


def load():
    loader = importlib.machinery.SourceFileLoader("prr_install", str(ROOT / "install"))
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    before = sys.dont_write_bytecode
    sys.dont_write_bytecode = True
    try:
        loader.exec_module(module)
    finally:
        sys.dont_write_bytecode = before
    return module


class CommandTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        patch = mock.patch.dict(os.environ, {"HOME": folder.name})
        patch.start()
        self.addCleanup(patch.stop)
        self.installer = load()
        self.command = self.home / ".local" / "bin" / "ai-pr-review"

    def run_quietly(self, call, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            call(*args)
        return out.getvalue()

    def test_a_backup_can_be_read_by_this_account_only(self):
        kept = self.installer.share() / "comments"
        kept.mkdir(parents=True)
        (kept / "one.json").write_text("{}")
        self.installer.backup()
        target = next(self.installer.share().glob("backup-*"))
        self.assertEqual(target.stat().st_mode & 0o777, 0o700)
        self.assertEqual((target / "comments" / "one.json").read_text(), "{}")

    def test_a_reused_process_number_is_not_a_running_review(self):
        runs = self.installer.state() / "runs"
        runs.mkdir(parents=True)
        other = subprocess.Popen(["sleep", "30"])
        self.addCleanup(other.wait)
        self.addCleanup(other.kill)
        born = subprocess.run(["ps", "-o", "lstart=", "-p", str(other.pid)], capture_output=True, text=True,
                              env=dict(os.environ, LC_ALL="C", TZ="UTC")).stdout.strip()
        for since, running in (("Mon Jan  1 00:00:00 2001", False), (born, True)):
            (runs / "acme-widgets-7.json").write_text(json.dumps({"state": "running", "pid": other.pid, "born": since}))
            self.assertEqual(self.installer.review_running(), running, since)

    def test_uninstall_removes_an_old_command_and_keeps_comments(self):
        self.installer.install_helper()
        self.command.parent.mkdir(parents=True)
        self.command.write_text("#!/bin/sh\n%s\n" % self.installer.COMMAND_MARK)
        kept = self.installer.share() / "comments"
        kept.mkdir()
        self.run_quietly(self.installer.uninstall)
        self.assertFalse(self.command.exists())
        self.assertFalse((self.installer.share() / "helper").exists())
        self.assertTrue(kept.is_dir())

    def test_a_first_install_says_how_to_load_and_an_update_says_reload(self):
        os.environ.pop("AI_PR_REVIEW_EXTENSION_DIR", None)
        with mock.patch.multiple(self.installer, install_helper=mock.DEFAULT, register=mock.DEFAULT, backup=mock.DEFAULT,
                                 review_running=mock.Mock(return_value=False)):
            first = self.run_quietly(self.installer.install)
            again = self.run_quietly(self.installer.install)
        self.assertIn("Load unpacked and choose %s" % self.installer.extension_dir().resolve(), first)
        self.assertNotIn("Reload", first)
        self.assertIn("press Reload", again)
        self.assertNotIn("Load unpacked", again)

    def test_someone_elses_command_is_left_alone(self):
        self.command.parent.mkdir(parents=True)
        self.command.write_text("mine\n")
        self.assertIn("left alone", self.run_quietly(self.installer.uninstall))
        self.assertEqual(self.command.read_text(), "mine\n")


if __name__ == "__main__":
    unittest.main()
