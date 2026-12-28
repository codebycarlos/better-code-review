"""./install: uninstall, backup and the check for a running review. Always a temporary home folder."""
import contextlib
import importlib.machinery
import importlib.util
import io
import json
import os
import struct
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

    def extension(self, folder, version, text):
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "manifest.json").write_text(json.dumps({"version": version}))
        (folder / "a.js").write_text(text)
        (folder / self.installer.MARKER).write_text("")

    def installed(self, version, text):
        self.extension(self.installer.extension_dir(), version, text)
        helper = self.installer.share() / "helper" / version
        helper.mkdir(parents=True, exist_ok=True)
        (helper / "launcher").write_text(text)

    def source(self, version, text):
        self.installer.ROOT = self.home / "checkout"
        self.extension(self.installer.ROOT / "extension", version, text)

    def test_rollback_brings_back_the_extension_and_its_helper(self):
        os.environ.pop("AI_PR_REVIEW_EXTENSION_DIR", None)
        self.installed("1.0", "old")
        self.source("1.0", "new")
        self.installer.keep_previous()
        self.installed("1.0", "new")
        self.installer.keep_previous()      # a retry keeps the first pair
        register = mock.Mock()
        with mock.patch.multiple(self.installer, register=register, review_running=mock.Mock(return_value=False)):
            self.run_quietly(self.installer.rollback)
        helper = self.installer.share() / "helper" / "1.0" / "launcher"
        self.assertEqual((self.installer.extension_dir() / "a.js").read_text(), "old")
        self.assertEqual(helper.read_text(), "old")
        register.assert_called_once_with(helper)

    def test_rollback_refuses_an_extension_from_before_the_helper_was_merged(self):
        os.environ.pop("AI_PR_REVIEW_EXTENSION_DIR", None)
        self.installed("1.0", "new")
        self.extension(self.installer.share() / "extension-previous", "0.9", "'com.ai_pr_review.helper'")
        with mock.patch.object(self.installer, "review_running", return_value=False):
            with self.assertRaises(self.installer.Stop):
                self.installer.rollback()
        self.assertEqual((self.installer.extension_dir() / "a.js").read_text(), "new")

    def test_the_launcher_keeps_the_account_folders(self):
        with mock.patch.dict(os.environ, {"CODEX_HOME": "/x/codex", "CLAUDE_CONFIG_DIR": "/x/claude"}):
            text = self.installer.install_helper().read_text()
        self.assertIn("CODEX_HOME=/x/codex; export CODEX_HOME", text)
        self.assertIn("CLAUDE_CONFIG_DIR=/x/claude; export CLAUDE_CONFIG_DIR", text)

    def test_cancelling_stops_an_adapter_that_does_not_listen(self):
        folder = self.home / ".local/share/better-code-review/adapters/deaf"
        folder.mkdir(parents=True)
        (folder / "adapter").write_text("#!/bin/sh\necho $$ > \"$HOME/pid\"\nexec sleep 30\n")
        (folder / "adapter").chmod(0o755)
        body = json.dumps({"ai": "deaf", "interface": 1, "job": "hello", "input": {}}).encode()
        done = subprocess.run([sys.executable, "-B", str(Path(__file__).resolve().parents[2] / "helper" / "host.py")],
                              input=struct.pack("<I", len(body)) + body, capture_output=True, timeout=10)
        self.assertIn(b'"failed"', done.stdout)
        pid = self.home / "pid"
        if pid.exists():
            with self.assertRaises(ProcessLookupError):
                os.kill(int(pid.read_text()), 0)

    def test_the_same_extension_ignores_the_version_name_and_build(self):
        one, two = self.home / "one", self.home / "two"
        self.extension(one, "1.0", "x")
        self.extension(two, "1.0", "x")
        (two / "manifest.json").write_text(json.dumps({"version": "1.0", "version_name": "1.0 (abc)"}))
        (two / "build.json").write_text("{}")
        self.assertTrue(self.installer.same_extension(one, two))
        (two / "a.js").write_text("y")
        self.assertFalse(self.installer.same_extension(one, two))

    def test_someone_elses_folder_is_refused(self):
        other = self.home / "mine"
        other.mkdir()
        (other / "keep").write_text("x")
        link = self.home / "link"
        link.symlink_to(other)
        for target in (other, link):
            with self.assertRaises(self.installer.Stop):
                self.installer.check_copy(target)

    def test_an_interrupted_swap_leaves_the_old_folder_whole(self):
        old, new = self.home / "old", self.home / "new"
        self.extension(old, "1.0", "old")
        self.extension(new, "2.0", "new")
        rename = Path.rename

        def stop_at_the_new_one(path, target):
            if path.name.endswith(".installing"):
                raise KeyboardInterrupt
            return rename(path, target)

        for patch in (mock.patch.object(Path, "rename", stop_at_the_new_one),
                      mock.patch.object(self.installer.shutil, "copytree", side_effect=OSError("full"))):
            with patch, self.assertRaises((KeyboardInterrupt, OSError)):
                self.installer.replace_folder(new, old)
            self.assertEqual((old / "a.js").read_text(), "old")
            self.installer.check_copy(old)

    STORE_ID = "abcdefghijklmnop" * 2

    def store_run(self, *args):
        with mock.patch.multiple(self.installer, review_running=mock.Mock(return_value=False), build=mock.DEFAULT) as build:
            out, err = io.StringIO(), io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = self.installer.main(list(args))
        return code, out.getvalue() + err.getvalue(), build["build"]

    def origins(self):
        root, _ = next(self.installer.native_folders())
        return json.loads((root / "NativeMessagingHosts" / (self.installer.HOST_NAME + ".json")).read_text())["allowed_origins"]

    def test_a_store_id_installs_the_helper_alone_and_is_remembered(self):
        os.environ.pop("AI_PR_REVIEW_EXTENSION_DIR", None)
        both = ["chrome-extension://%s/" % one for one in (self.installer.extension_id(), self.STORE_ID)]
        for args in (("--extension-id", self.STORE_ID), ()):
            code, said, build = self.store_run(*args)
            self.assertEqual(code, 0, said)
            self.assertIn("installed for extension " + self.STORE_ID, said)
            build.assert_not_called()
            self.assertFalse(self.installer.extension_dir().exists())
            self.assertEqual(self.origins(), both)
        self.run_quietly(self.installer.uninstall)
        self.assertEqual(self.installer.store_id(), "")

    def test_without_a_store_id_only_the_manifest_key_is_allowed(self):
        self.installer.register(self.home / "launcher")
        self.assertEqual(self.origins(), ["chrome-extension://%s/" % self.installer.extension_id()])

    def test_a_copy_to_load_is_still_updated_after_a_store_id(self):
        os.environ.pop("AI_PR_REVIEW_EXTENSION_DIR", None)
        self.store_run("--extension-id", self.STORE_ID)
        self.extension(self.installer.extension_dir(), "0.0.1", "old")
        code, said, build = self.store_run()
        self.assertEqual(code, 0, said)
        build.assert_called_once()
        self.assertIn("press Reload", said)
        self.assertEqual(len(self.origins()), 2)

    def test_a_wrong_extension_id_changes_nothing(self):
        for wrong in ("", "abc", "z" * 32, self.STORE_ID + "/", self.STORE_ID.upper()):
            code, said, _ = self.store_run("--extension-id", wrong)
            self.assertEqual(code, 2, wrong)
            self.assertIn("not an extension ID", said)
        self.assertFalse(self.installer.share().exists())

    def test_another_extension_folder_is_remembered(self):
        with mock.patch.dict(os.environ, {"AI_PR_REVIEW_EXTENSION_DIR": str(self.home / "elsewhere")}):
            self.installer.remember_dir()
        os.environ.pop("AI_PR_REVIEW_EXTENSION_DIR", None)
        self.assertEqual(self.installer.extension_dir(), self.home / "elsewhere")


if __name__ == "__main__":
    unittest.main()
