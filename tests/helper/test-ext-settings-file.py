#!/usr/bin/env python3
"""The settings file requests of the helper, in a temporary HOME: round trip, unknown keys, an invalid file, callers and open."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "helper"))

import host  # noqa: E402
from ops import settings_file  # noqa: E402


class SettingsFile(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        patch = mock.patch.dict(os.environ, {"HOME": temp.name})
        patch.start()
        self.addCleanup(patch.stop)
        self.file = Path(temp.name) / ".config" / "ai-pr-review" / "settings.json"

    def ask(self, op, caller="extension", **fields):
        return host.answer(dict(fields, v=2, op=op, caller=caller))

    def put(self, text):
        self.file.parent.mkdir(parents=True, exist_ok=True)
        self.file.write_text(text, encoding="utf-8")

    def test_round_trip_keeps_unknown_keys(self):
        first = self.ask("settings_read")
        self.assertEqual((first["exists"], first["rev"], first["data"]), (False, "", {}))
        self.assertTrue(self.ask("settings_write", values={"editor": "zed"}, rev="")["written"])
        self.put(json.dumps({"editor": "zed", "mine": [1], "folders": {"a/b": "/x"}}))
        read = self.ask("settings_read")
        wrote = self.ask("settings_write", values={"editor": "vscode", "ask": False}, rev=read["rev"])
        self.assertTrue(wrote["written"])
        self.assertEqual(json.loads(self.file.read_text()), {"editor": "vscode", "mine": [1], "folders": {"a/b": "/x"}, "ask": False})
        self.assertEqual(self.file.stat().st_mode & 0o077, 0)

    def test_an_invalid_file_is_reported_and_never_overwritten(self):
        for text in ('{"editor": ', "[1]", "x" * (settings_file.LIMIT + 1)):
            self.put(text)
            read = self.ask("settings_read")
            self.assertTrue(read["problem"], text[:20])
            self.assertFalse(self.ask("settings_write", values={"editor": "zed"}, rev=read["rev"])["written"])
            self.assertEqual(self.file.read_text(), text)

    def test_a_file_changed_since_it_was_read_is_not_overwritten(self):
        self.put("{}")
        rev = self.ask("settings_read")["rev"]
        self.put('{"ask": false}')
        self.assertFalse(self.ask("settings_write", values={"ask": True}, rev=rev)["written"])
        self.assertEqual(self.file.read_text(), '{"ask": false}')

    def test_only_known_keys_of_the_right_type_are_written(self):
        for values in ({"ask": "no"}, {"folders": {"a/b": 1}}, {"prompts": {"review": 1}}, {"prompts": "x"}, "x"):
            self.assertEqual(self.ask("settings_write", values=values, rev="")["state"], "bad-message", values)
        self.assertFalse(self.file.exists())

    def test_an_unknown_key_is_skipped_and_the_rest_saved(self):
        self.assertEqual(self.ask("settings_write", values={"command": "rm"}, rev="")["skipped"], ["command"])
        self.assertFalse(self.file.exists())
        wrote = self.ask("settings_write", values={"command": "rm", "ask": False}, rev="")
        self.assertEqual((wrote["written"], wrote["skipped"]), (True, ["command"]))
        self.assertEqual(json.loads(self.file.read_text()), {"ask": False})

    def test_a_page_may_not_ask(self):
        for name in settings_file.OPS:
            self.assertEqual(self.ask(name, caller="github")["state"], "not-allowed", name)

    def test_open_takes_no_path_and_opens_only_the_settings_file(self):
        with mock.patch.object(settings_file, "opener", return_value=["editor"]), mock.patch.object(settings_file.subprocess, "Popen") as run:
            self.assertTrue(self.ask("settings_open", path="/etc/passwd", command="rm")["ok"])
        self.assertEqual(run.call_args[0][0], ["editor", str(self.file)])
        self.assertEqual(json.loads(self.file.read_text()), {})


if __name__ == "__main__":
    unittest.main()
