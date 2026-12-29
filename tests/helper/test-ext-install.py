"""./install: uninstall, backup and the check for a running review. Always a temporary home folder."""
import contextlib
import importlib.machinery
import importlib.util
import io
import json
import os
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


    def extension(self, folder, version, text):
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "manifest.json").write_text(json.dumps({"version": version}))
        (folder / "a.js").write_text(text)
        (folder / self.installer.MARKER).write_text("")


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
            self.assertIn("(Extension ID: %s)" % self.STORE_ID, said)
            build.assert_not_called()
            self.assertFalse(self.installer.extension_dir().exists())
            self.assertEqual(self.origins(), both)
        self.run_quietly(self.installer.uninstall)
        self.assertEqual(self.installer.store_id(), "")


if __name__ == "__main__":
    unittest.main()
