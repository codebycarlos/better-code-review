"""Run: python3 helper/adapters/claude/tests/test_plugin.py. Fake claude and gh, a throwaway HOME, no network."""
import json
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

PLUGIN = Path(__file__).resolve().parent.parent
URL = "https://github.com/acme/app/pull/12"


class Base(unittest.TestCase):
    def setUp(self):
        self.home = Path(tempfile.mkdtemp(prefix="bcr-test-"))
        self.addCleanup(shutil.rmtree, self.home, ignore_errors=True)
        binaries = self.home / ".local" / "bin"
        binaries.mkdir(parents=True)
        for name in ("claude", "gh"):
            shutil.copy(PLUGIN / "tests" / ("fake_%s.py" % name), binaries / name)
            (binaries / name).chmod(0o755)
        self.env = {"HOME": str(self.home), "PATH": "%s:/usr/bin:/bin" % binaries}
        self.data = self.home / ".local/share/better-code-review/claude"

    def fake(self, **what):
        (self.home / "fake.json").write_text(json.dumps(what))

    def calls(self):
        path = self.home / "calls.jsonl"
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    def ask(self, job, given=None, plugin=PLUGIN, interface=1):
        data = json.dumps({"interface": interface, "job": job, "input": given or {}}).encode()
        child = subprocess.Popen([sys.executable, str(plugin / "helper/adapter.py")], env=self.env,
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        child.stdin.write(struct.pack("=I", len(data)) + data)
        child.stdin.flush()
        size = struct.unpack("=I", child.stdout.read(4))[0]
        answer = json.loads(child.stdout.read(size))
        child.stdin.close()
        child.stdout.close()
        child.wait()
        return answer

    def output(self, job, given=None):
        answer = self.ask(job, given)
        self.assertTrue(answer["ok"], answer)
        return answer["output"]

    def comments(self, *keys, **more):
        thread = [{"author": "me", "mine": True, "body": "Nitpick: maybe reset `total` here?"}]
        return dict({"pr": {"url": URL}, "request": "Why?",
                     "comments": [{"key": k, "path": "src/basket.ts", "thread": thread} for k in keys]}, **more)

    def review(self, given=None):
        review_id = self.output("review", given or {"pr": {"url": URL}})["id"]
        return review_id, self.ended()

    def ended(self):
        for _ in range(200):
            review = self.output("reviews", {"pr": {"url": URL}})["reviews"][0]
            if review["state"] != "running":
                return review
            time.sleep(0.1)
        self.fail("the review did not end")


class Reviews(Base):
    def finding(self, **more):
        self.fake(answer={"summary": "One bug.", "findings": [dict(
            {"path": "src/basket.ts", "side": "RIGHT", "line": 2, "title": "Total is overwritten",
             "body": "This keeps only the last price. <!-- hidden -->",
             "convention": "Test the behaviour, not the code inside"},
        ), {"path": "src/other.ts", "side": "RIGHT", "line": 9, "title": "Not in the diff", "body": "No."}]}, **more)

    def conventions(self):
        shutil.copytree(PLUGIN / "conventions", self.data / "conventions")

    def test_a_review_adds_pending_comments_and_never_submits(self):
        self.conventions()
        self.finding()
        review_id, review = self.review()
        self.assertEqual("done", review["state"], review)
        [finding] = review["findings"]
        self.assertEqual("added", finding["comment"]["result"])
        self.assertNotIn("hidden", finding["body"])
        self.assertEqual("Test the behaviour, not the code inside", finding["convention"]["title"])
        self.assertEqual(5, review["conventions"]["count"])
        github = json.loads((self.home / "github.json").read_text())
        self.assertIn("<!-- pr-review:1 review=%s finding=f1 match=" % review_id, github["comments"][0])
        self.assertNotIn("event", " ".join(sum(github["mutations"], [])).lower())
        self.review()
        newest = self.ended()
        # both reviews are made within a second or so: the second must still come first
        self.assertNotEqual(review_id, newest["id"])
        self.assertEqual("already_there", newest["findings"][0]["comment"]["result"])

    def test_a_deleted_finding_is_passed_to_the_next_review(self):
        self.finding()
        self.review()
        github = json.loads((self.home / "github.json").read_text())
        (self.home / "github.json").write_text(json.dumps(dict(github, comments=[])))
        self.review()
        prompt = self.calls()[-1]["prompt"]
        self.assertIn("Do not report these points again", prompt)
        self.assertIn("Total is overwritten", prompt)

    def repo(self, **files):
        (self.home / "repo.json").write_text(json.dumps({name + ".md": text for name, text in files.items()}))


if __name__ == "__main__":
    unittest.main()
