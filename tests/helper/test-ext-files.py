"""helper/ops/files.py: every changed file with the viewer's Viewed mark. GitHub is a fake `gh`."""
import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))

from ops import HostError, files  # noqa: E402

FAKE = r'''#!/usr/bin/env python3
import json, sys
state = json.load(open(%r))
args = sys.argv[1:]
open(%r, "a").write(json.dumps(args) + "\n")
if state.get("fail"):
    sys.stderr.write("offline\n"); sys.exit(1)
fields = dict(a.split("=", 1) for a in args if "=" in a)
at = int(fields.get("after", "0"))
rows = state["files"]
print(json.dumps({"data": {"repository": {"pullRequest": {"headRefOid": state["heads"][min(at // 100, len(state["heads"]) - 1)],
      "files": {"totalCount": state.get("total", len(rows)), "pageInfo": {"hasNextPage": at + 100 < len(rows), "endCursor": str(at + 100)},
                "nodes": [{"path": p, "viewerViewedState": s, "additions": len(p), "deletions": 2} for p, s in rows[at:at + 100]]}}}}}))
'''


class Files(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        old = os.environ.copy()
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
        os.environ["PATH"] = str(root) + os.pathsep + os.environ["PATH"]
        self.calls, self.state = root / "calls.txt", root / "state.json"
        gh = root / "gh"
        gh.write_text(FAKE % (str(self.state), str(self.calls)))
        gh.chmod(gh.stat().st_mode | stat.S_IEXEC)

    def world(self, rows, **more):
        self.state.write_text(json.dumps(dict({"heads": ["a" * 40]}, files=rows, **more)))

    def ask(self, **fields):
        return files.pr_files(dict({"v": 2, "caller": "github", "owner": "acme", "repo": "widgets", "pr": "7"}, **fields))

    def test_each_state_in_the_order_github_gives(self):
        self.world([["b.py", "VIEWED"], ["a.py", "UNVIEWED"], ["c d.py", "DISMISSED"]])
        self.assertEqual(self.ask(), {"head": "a" * 40, "files": [
            
            {"path": "b.py", "state": "viewed", "additions": 4, "deletions": 2}, {"path": "a.py", "state": "unviewed", "additions": 4, "deletions": 2},
            {"path": "c d.py", "state": "changed", "additions": 6, "deletions": 2}]})

    def test_every_page_is_read_and_nothing_is_written(self):
        self.world([["f%03d.py" % n, "VIEWED" if n % 2 else "UNVIEWED"] for n in range(250)])
        found = self.ask()["files"]
        self.assertEqual((len(found), found[-1]), (250, {"path": "f249.py", "state": "viewed", "additions": 7, "deletions": 2}))
        calls = [json.loads(line) for line in self.calls.read_text().splitlines()]
        self.assertEqual(len(calls), 3)
        for args in calls:
            self.assertEqual(args[:2], ["api", "graphql"])
            self.assertNotIn("mutation", " ".join(args))

    def test_a_list_that_is_not_whole_is_never_sent(self):
        many = [["f%03d.py" % n, "VIEWED"] for n in range(150)]
        for more in ({"total": 151}, {"heads": ["a" * 40, "b" * 40]}, {"fail": True}):
            self.world(many, **more)
            found = self.ask()
            self.assertEqual(list(found), ["unavailable"], more)

    def test_a_pull_request_with_no_files(self):
        self.world([])
        self.assertEqual(self.ask()["files"], [])

    def test_other_callers_and_bad_names_are_refused(self):
        for fields, state in (({"caller": "page"}, "not-allowed"), ({"pr": "x"}, "bad-message"), ({"owner": "a b"}, "bad-message")):
            with self.assertRaises(HostError) as caught:
                self.ask(**fields)
            self.assertEqual(caught.exception.state, state)


if __name__ == "__main__":
    unittest.main()
