"""The extension's own review path, end to end: commands.json names a reviewer that only follows the contract."""
import json
import os
import subprocess
import sys
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent.parent / "helper"))

import ext_fixtures  # noqa: E402
import host as ext_host  # noqa: E402
from ops import start  # noqa: E402

WHO = {"owner": "acme", "repo": "widgets", "pr": "42"}
HEAD = "1" * 40
REVIEWER = """#!/bin/sh
# The ten-line fake reviewer: the prompt comes on stdin, the review goes to AI_PR_REVIEW_FILE.
prompt=$(cat)
cat > "$AI_PR_REVIEW_FILE" <<END
{"format": 1, "id": "fake-1", "pr": "$AI_PR_REVIEW_PR", "head_sha": "%s",
 "created_at": "2026-12-20T10:00:00Z", "state": "done", "verdict": "comment", "summary": "$prompt",
 "findings": [{"id": "f1", "title": "Check the result", "body": "It can be null.", "path": "a.ts", "line": 3}]}
END
""" % HEAD


class Reviewer(unittest.TestCase):
    def setUp(self):
        self.home = ext_fixtures.temp_home(self)
        clone = self.home / "Code" / "widgets"
        clone.mkdir(parents=True)
        for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/widgets.git"]):
            subprocess.run(["git", "-C", str(clone)] + args, check=True, capture_output=True)

    def ask(self, op, **fields):
        return ext_host.answer(dict(v=2, op=op, caller="extension", **fields))

    def commands(self, text):
        path = self.home / ".config" / "ai-pr-review" / "commands.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def reviewer(self, script, *args):
        path = self.home.parent / "reviewer.sh"
        path.write_text(script)
        path.chmod(0o755)
        self.commands(json.dumps({"review": [str(path), *args]}))

    def run_review(self):
        self.assertEqual(self.ask("start_review", prompt="Review it.", folder=str(self.home / "Code" / "widgets"), **WHO), {"v": 2, "ok": True, "started": True})
        end = time.time() + 20
        while True:
            status = self.ask("review_status", head=HEAD, **WHO)
            if status["running"] is None or time.time() > end:
                return status
            time.sleep(0.1)

    def test_missing_and_broken_commands_start_nothing(self):
        for state, text in (("missing", None), ("broken", "{nope"), ("broken", '{"review": "sh -c x"}')):
            if text is not None:
                self.commands(text)
            got = self.ask("start_review", prompt="Review it.", folder=str(self.home / "Code" / "widgets"), **WHO)
            self.assertEqual((got["started"], got["reason"]), (False, "no-command"), text)
            self.assertEqual(self.ask("review_status", **WHO)["commands"], state)

    def test_a_finding_the_reviewer_saves_is_listed_read_and_in_the_status(self):
        self.reviewer(REVIEWER)
        status = self.run_review()
        self.assertEqual((status["running"], status["last"]), (None, None), status)
        self.assertEqual((status["review"]["findings"], status["review"]["matches_head"], status["review"]["decision"]), (1, True, "Comment"))
        listed = self.ask("list_reviews", head=HEAD, **WHO)
        got = self.ask("get_review", review_id=listed["pick"])
        self.assertEqual((got["review"]["summary"], got["findings"][0]["body"]), ("Review it.", "It can be null."))

    def test_placeholders_are_replaced_in_the_arguments(self):
        command = ["r", "--pr", "{pr}", "--out={file}", "--since={since}", "{since}", "{other} $HOME {pr"]
        self.assertEqual(start.filled(command, "P", "F {pr}", ""), ["r", "--pr", "P", "--out=F {pr}", "{other} $HOME {pr"])
        self.assertEqual(start.filled(command, "P", "F", "abc")[3:6], ["--out=F", "--since=abc", "abc"])

    def test_a_reviewer_is_given_the_file_as_an_argument(self):
        self.reviewer(REVIEWER.replace('"$AI_PR_REVIEW_FILE"', '"$2"'), "--out", "{file}")
        self.assertEqual(self.run_review()["review"]["findings"], 1)

    def test_a_reviewer_that_saves_nothing_is_no_review(self):
        self.reviewer("#!/bin/sh\ncat >/dev/null\n")
        status = self.run_review()
        self.assertEqual((status["last"]["state"], status["review"]), ("no_review", None), status)


if __name__ == "__main__":
    unittest.main()
