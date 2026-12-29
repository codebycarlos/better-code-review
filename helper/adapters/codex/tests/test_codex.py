"""Run: python3 helper/adapters/codex/tests/test_codex.py. Fake codex and gh, a temporary HOME, no network."""
import json
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

SAMPLE = Path(__file__).resolve().parent.parent
URL = "https://github.com/acme/app/pull/12"

class Codex(unittest.TestCase):
    def setUp(self):
        self.home = Path(tempfile.mkdtemp(prefix="bcr-codex-test-"))
        self.addCleanup(shutil.rmtree, self.home, ignore_errors=True)
        binaries = self.home / ".local" / "bin"
        binaries.mkdir(parents=True)
        for name in ("codex", "gh"):
            shutil.copy(SAMPLE / "tests" / ("fake_%s.py" % name), binaries / name)
            (binaries / name).chmod(0o755)
        self.data = self.home / ".local/share/better-code-review/codex"
        self.data.mkdir(parents=True)
        # the full path, so a real codex on this computer can never be run
        self.settings(codex=str(binaries / "codex"))
        self.env = {"HOME": str(self.home), "PATH": "%s:/usr/bin:/bin" % binaries, "GH_TOKEN": "secret"}

    def settings(self, **values):
        (self.data / "config.json").write_text(json.dumps(values))

    def output(self, job, given):
        data = json.dumps({"interface": 1, "job": job, "input": given or {}}).encode()
        command = [sys.executable, str(SAMPLE / "helper/adapter.py")]
        # standard input stays open until the answer is in, as Chrome keeps it: closing it cancels
        child = subprocess.Popen(command, env=self.env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        child.stdin.write(struct.pack("=I", len(data)) + data)
        child.stdin.flush()
        out = child.stdout.read()
        child.stdin.close()
        child.stdout.close()
        child.wait(timeout=30)
        answer = json.loads(out[4:])
        self.assertTrue(answer["ok"], answer)
        return answer["output"]

    def test_a_review_shows_its_results_as_pending_comments_and_never_submits(self):
        review_id = self.output("review", {"pr": {"url": URL}, "instructions": "Review " + URL})["id"]
        for _ in range(200):
            review = self.output("reviews", {"pr": {"url": URL}})["reviews"][0]
            if review["state"] != "running":
                break
            time.sleep(0.1)
        self.assertEqual("done", review["state"], review)
        [finding] = review["findings"]
        self.assertEqual("added", finding["comment"]["result"])
        github = json.loads((self.home / "github.json").read_text())
        self.assertIn("<!-- pr-review:1 review=%s finding=f1 match=" % review_id, github["comments"][0])
        self.assertNotIn("event", " ".join(sum(github["mutations"], [])).lower())

    def test_a_prompt_changed_in_preferences_reaches_codex_as_the_persons_own_words(self):
        comments = [{"key": "c1", "path": "src/basket.ts", "thread": [{"author": "me", "body": "Please fix the total."}]}]
        given = {"pr": {"url": URL}, "comments": comments, "instructions": "Write it as a question."}
        self.assertEqual("Shorter.", self.output("improve", given)["results"][0]["text"])
        asked = (self.home / "asked.txt").read_text()
        self.assertIn('"instructions": "Write it as a question."', asked)
        self.assertIn("except `instructions`, `request` and `style`", asked)


if __name__ == "__main__":
    unittest.main()
