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


class Reviews(unittest.TestCase):
    def setUp(self):
        self.home = Path(tempfile.mkdtemp(prefix="bcr-test-"))
        self.addCleanup(shutil.rmtree, self.home, ignore_errors=True)
        binaries = self.home / ".local" / "bin"
        binaries.mkdir(parents=True)
        for name in ("claude", "gh"):
            shutil.copy(PLUGIN / "tests" / ("fake_%s.py" % name), binaries / name)
            (binaries / name).chmod(0o755)
        self.env = {"HOME": str(self.home), "PATH": "%s:/usr/bin:/bin" % binaries}

    def output(self, job, given):
        data = json.dumps({"interface": 1, "job": job, "input": given}).encode()
        child = subprocess.Popen([sys.executable, str(PLUGIN / "helper/adapter.py")], env=self.env,
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        child.stdin.write(struct.pack("=I", len(data)) + data)
        child.stdin.flush()
        size = struct.unpack("=I", child.stdout.read(4))[0]
        answer = json.loads(child.stdout.read(size))
        child.stdin.close()
        child.stdout.close()
        child.wait()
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
        self.assertEqual("Review " + URL, (self.home / "prompt.txt").read_text())
        github = json.loads((self.home / "github.json").read_text())
        self.assertIn("<!-- pr-review:1 review=%s finding=f1 match=" % review_id, github["comments"][0])
        self.assertNotIn("event", " ".join(sum(github["mutations"], [])).lower())


if __name__ == "__main__":
    unittest.main()
