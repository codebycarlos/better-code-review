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
FINDING = {"path": "src/basket.ts", "side": "RIGHT", "line": 2, "title": "Only the last price counts",
           "body": "`total` is replaced, not added to.", "convention": ""}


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

    def fake(self, **what):
        (self.home / "fake.json").write_text(json.dumps(what))

    def ask(self, job, given=None, program=None):
        data = json.dumps({"interface": 1, "job": job, "input": given or {}}).encode()
        command = [str(program)] if program else [sys.executable, str(SAMPLE / "helper/adapter.py")]
        # standard input stays open until the answer is in, as Chrome keeps it: closing it cancels
        child = subprocess.Popen(command, env=self.env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        child.stdin.write(struct.pack("=I", len(data)) + data)
        child.stdin.flush()
        out = child.stdout.read()
        child.stdin.close()
        child.stdout.close()
        child.wait(timeout=30)
        return json.loads(out[4:])

    def output(self, job, given=None):
        answer = self.ask(job, given)
        self.assertTrue(answer["ok"], answer)
        return answer["output"]

    def start(self):
        return self.output("review", {"pr": {"url": URL}})["id"]

    def newest(self):
        return self.output("reviews", {"pr": {"url": URL}})["reviews"][0]

    def ended(self):
        for _ in range(200):
            review = self.newest()
            if review["state"] != "running":
                return review
            time.sleep(0.1)
        self.fail("the review did not end")

    def call(self):
        for _ in range(100):
            try:
                return json.loads((self.home / "call.json").read_text())
            except (OSError, ValueError):
                time.sleep(0.1)
        self.fail("codex was not run")

    def comments(self, *keys, **more):
        thread = [{"author": "me", "mine": True, "body": "Nitpick: maybe reset `total` here?"}]
        return dict({"pr": {"url": URL}, "request": "Why?",
                     "comments": [{"key": k, "path": "src/basket.ts", "thread": thread} for k in keys]}, **more)

    def results(self, job, *results):
        self.fake(answer={"results": [dict({"key": "a"}, **one) for one in results]})
        return self.output(job, self.comments(*"abc"[:len(results)]))["results"]

    def github(self):
        return json.loads((self.home / "github.json").read_text())

    def test_a_review_adds_pending_comments_once_and_never_submits(self):
        self.fake(answer={"summary": "", "findings": [FINDING, FINDING]})
        first = self.start()
        [finding] = self.ended()["findings"]
        self.assertEqual({"result": "added", "node_id": "C_1", "id": 1001}, finding["comment"])
        github = self.github()
        self.assertIn("<!-- pr-review:1 review=%s finding=f1 match=" % first, github["comments"][0])
        self.assertNotIn("event", " ".join(sum(github["mutations"], [])).lower())
        self.assertEqual(2, len(github["mutations"]))
        self.start()
        self.assertEqual("already_there", self.ended()["findings"][0]["comment"]["result"])
        self.assertEqual(1, len(self.github()["comments"]))

    def test_a_deleted_finding_is_passed_to_the_next_review(self):
        self.fake(answer={"summary": "", "findings": [FINDING]})
        self.start()
        self.ended()
        (self.home / "github.json").write_text(json.dumps(dict(self.github(), comments=[])))
        self.start()
        self.ended()
        prompt = self.call()["prompt"]
        self.assertIn("Do not report these points again", prompt)
        self.assertIn(FINDING["title"], prompt)


if __name__ == "__main__":
    unittest.main()
