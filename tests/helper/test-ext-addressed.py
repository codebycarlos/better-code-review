"""The helper's `addressed` (helper/ops/addressed.py). `gh` is a stand-in script first on PATH, so GitHub is never reached."""
import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))

from ops import HostError, addressed, start  # noqa: E402

STUB = """#!/usr/bin/env python3
import json, os, sys
path = os.environ["STUB_GH"]
args = " ".join(sys.argv[1:])
with open(path + ".log", "a") as f:
    f.write(args + "\\n")
for key, text, code in json.load(open(path)):
    if key in args:
        (sys.stderr if code else sys.stdout).write(text)
        sys.exit(code)
sys.stderr.write("no stand-in answer for " + args)
sys.exit(1)
"""
HEAD, C1 = "b" * 40, "a" * 40
EARLY, LATE = "2026-01-01T10:00:00Z", "2026-01-02T10:00:00Z"
A_PATCH = "@@ -8,6 +8,7 @@ def f\n l8\n l9\n l10\n-old11\n+new11\n+extra\n l12\n l13\n"
B_PATCH = "@@ -5,3 +5,3 @@ def g\n l5\n-old6\n+new6\n l7\n"
A_FILE = {"filename": "a.py", "status": "modified", "changes": 3, "patch": A_PATCH}
B_FILE = {"filename": "b.py", "status": "modified", "changes": 2, "patch": B_PATCH}


class Fails:
    def __init__(self, message):
        self.message = message


def lines(rows):
    return "".join(json.dumps(r) + "\n" for r in rows)


def mine(cid, path, at, **more):
    row = {"id": cid, "user": {"login": "reviewer"}, "path": path, "line": at, "original_line": at, "side": "RIGHT", "commit_id": C1,
           "original_commit_id": C1, "created_at": EARLY, "body": "Please check this", "html_url": "https://github.com/acme/widgets/pull/7#discussion_r%d" % cid}
    row.update(more)
    return row


def thread(first, resolved=False, outdated=False):
    return {"isResolved": resolved, "isOutdated": outdated, "comments": {"nodes": [{"databaseId": first}]}}


def graphql(threads, more=False):
    page = {"hasNextPage": more, "endCursor": "next" if more else ""}
    return {"data": {"repository": {"pullRequest": {"reviewThreads": {"pageInfo": page, "nodes": threads}}}}}


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(os.path.realpath(self.tmp.name))
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.fixture = self.root / "answers.json"
        self.log = Path(str(self.fixture) + ".log")
        old = os.environ.copy()
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
        os.environ.update(PATH=str(self.bin) + os.pathsep + "/usr/bin" + os.pathsep + "/bin", STUB_GH=str(self.fixture))
        old_extra = start.EXTRA_PATH
        start.EXTRA_PATH = ()
        self.addCleanup(lambda: setattr(start, "EXTRA_PATH", old_extra))
        stub = self.bin / "gh"
        stub.write_text(STUB)
        stub.chmod(stub.stat().st_mode | stat.S_IEXEC)
        addressed._cache.clear()
        self.clock = [1000.0]
        old_now = addressed.now
        addressed.now = lambda: self.clock[0]
        self.addCleanup(lambda: setattr(addressed, "now", old_now))

    def answers(self, *pairs):
        rows = []
        for key, value in pairs:
            if isinstance(value, Fails):
                rows.append([key, value.message, 1])
            else:
                rows.append([key, value if isinstance(value, str) else json.dumps(value), 0])
        self.fixture.write_text(json.dumps(rows))

    def calls(self):
        return self.log.read_text().splitlines() if self.log.exists() else []

    def compare_calls(self):
        return [c for c in self.calls() if "compare/" in c]

    def ask(self, **kw):
        return addressed.addressed(dict({"v": 2, "caller": "extension", "owner": "acme", "repo": "widgets", "pr": "7"}, **kw))

    def scene(self, comments, files=(A_FILE, B_FILE), threads=(), pending=None, graph=None, compare=None):
        """The pull request: its review comments, the compare from the comments' commit to the head, the threads and a pending review."""
        if graph is None:
            graph = graphql(list(threads))
        if compare is None:
            compare = {"status": "ahead", "files": list(files)}
        reviews = [{"id": 5, "user": {"login": "someone"}, "state": "APPROVED"}]
        pairs = [("api user", "reviewer\n"), ("pulls/7 --jq", HEAD + "\n")]
        if pending is not None:
            reviews.append({"id": 99, "user": {"login": "reviewer"}, "state": "PENDING"})
            pairs.append(("reviews/99/comments", lines(pending)))
        pairs += [("pulls/7/reviews", lines(reviews)), ("pulls/7/comments", lines(comments)), ("graphql", graph), ("compare/", compare)]
        self.answers(*pairs)


class TestStates(Base):
    def test_each_state_comes_from_facts_only(self):
        comments = [
            mine(1, "a.py", 10),
            mine(2, "b.py", 50),
            mine(3, "c.py", 30),
            mine(4, "d.py", 20, line=None),
            mine(5, "e.py", 20),
            mine(6, "e.py", 20, user={"login": "author"}, in_reply_to_id=5, created_at=LATE),
            mine(7, "f.py", 12, side="LEFT"),
            mine(8, "a.py", 10, user={"login": "someone"}),
            mine(9, "a.py", 10, in_reply_to_id=1, created_at=LATE),
        ]
        self.scene(comments, threads=[thread(3, resolved=True)])
        out = self.ask()
        states = {r["id"]: r["state"] for r in out["comments"]}
        self.assertEqual(states, {1: "Code changed nearby", 2: "No change", 3: "Resolved", 4: "Outdated", 5: "Replied", 7: "Not known"})
        self.assertEqual(out["total"], 6)
        self.assertEqual(out["login"], "reviewer")
        self.assertTrue(out["threads_known"])
        self.assertEqual(out["counts"], {"Resolved": 1, "Outdated": 1, "Code changed nearby": 1, "Replied": 1, "No change": 1, "Not known": 1})
        self.assertEqual(out["unavailable"], "")

    def test_the_changed_hunk_and_its_compare_come_with_the_state(self):
        self.scene([mine(1, "a.py", 10)])
        row = self.ask()["comments"][0]
        self.assertEqual(row["hunk"][0], "@@ -8,6 +8,7 @@ def f")
        self.assertIn("+new11", row["hunk"])
        self.assertEqual(row["replies"], 0)
        self.assertEqual(row["compare_url"], "https://github.com/acme/widgets/compare/%s...%s" % (C1, HEAD))
        self.assertEqual(row["url"], "https://github.com/acme/widgets/pull/7#discussion_r1")
        self.assertEqual(row["excerpt"], "Please check this")

    def test_one_compare_serves_every_comment_on_the_same_commit(self):
        self.scene([mine(1, "a.py", 10), mine(2, "b.py", 50)])
        self.ask()
        self.assertEqual(len(self.compare_calls()), 1)

    def test_the_distance_is_three_lines_either_way(self):
        for line, expected in ((8, "Code changed nearby"), (14, "Code changed nearby"), (7, "No change"), (16, "No change")):
            addressed._cache.clear()
            self.scene([mine(1, "a.py", line)])
            self.assertEqual(self.ask()["comments"][0]["state"], expected, "a comment on line %d" % line)

    def test_a_file_that_is_gone_or_a_patch_left_out(self):
        files = [{"filename": "a.py", "status": "removed", "changes": 9}, {"filename": "b.py", "status": "modified", "changes": 900}]
        self.scene([mine(1, "a.py", 10), mine(2, "b.py", 10)], files=files)
        states = {r["id"]: r["state"] for r in self.ask()["comments"]}
        self.assertEqual(states, {1: "Code changed nearby", 2: "Not known"})

    def test_a_renamed_file_is_followed(self):
        files = [{"filename": "new.py", "previous_filename": "old.py", "status": "renamed", "changes": 3, "patch": A_PATCH}]
        self.scene([mine(1, "old.py", 10)], files=files)
        self.assertEqual(self.ask()["comments"][0]["state"], "Code changed nearby")

    def test_a_comment_on_the_head_commit_has_no_change(self):
        self.scene([mine(1, "a.py", 10, original_commit_id=HEAD)])
        row = self.ask()["comments"][0]
        self.assertEqual((row["state"], row["changed"]), ("No change", False))
        self.assertEqual(self.compare_calls(), [])

    def test_a_resolved_thread_beats_changed_lines(self):
        self.scene([mine(1, "a.py", 10)], threads=[thread(1, resolved=True)])
        row = self.ask()["comments"][0]
        self.assertEqual((row["state"], row["changed"], row["resolved"]), ("Resolved", True, True))

    def test_github_marking_a_thread_outdated_counts(self):
        self.scene([mine(1, "b.py", 50)], threads=[thread(1, outdated=True)])
        self.assertEqual(self.ask()["comments"][0]["state"], "Outdated")

    def test_the_pending_comments_are_listed_and_marked(self):
        self.scene([mine(1, "b.py", 50)], pending=[mine(100, "a.py", 11)])
        rows = {r["id"]: r for r in self.ask()["comments"]}
        self.assertEqual((rows[1]["pending"], rows[100]["pending"]), (False, True))
        self.assertEqual(rows[100]["state"], "Code changed nearby")

    def test_a_pending_comment_that_is_also_in_the_list_counts_once(self):
        both = mine(1, "b.py", 50)
        self.scene([both], pending=[both])
        out = self.ask()
        self.assertEqual(out["total"], 1)
        self.assertTrue(out["comments"][0]["pending"])

    def test_no_state_ever_claims_a_fix(self):
        self.scene([mine(1, "a.py", 10), mine(2, "b.py", 50)])
        out = self.ask()
        self.assertTrue(set(out["counts"]) <= set(addressed.STATES))
        self.assertNotRegex(json.dumps(out["counts"]).lower(), "fixed|addressed|done")


class TestFailures(Base):
    def test_threads_that_cannot_be_read_never_become_resolved(self):
        self.scene([mine(1, "b.py", 50)], graph=Fails("GraphQL: forbidden"))
        out = self.ask()
        self.assertFalse(out["threads_known"])
        self.assertEqual(out["comments"][0]["state"], "No change")

    def test_a_compare_that_fails_leaves_the_lines_not_known(self):
        self.scene([mine(1, "a.py", 10)], compare=Fails("Not Found"))
        self.assertEqual(self.ask()["comments"][0]["state"], "Not known")

    def test_a_reply_still_counts_when_the_compare_fails(self):
        reply = mine(2, "a.py", 10, in_reply_to_id=1, created_at=LATE, user={"login": "author"})
        self.scene([mine(1, "a.py", 10), reply], compare=Fails("Not Found"))
        self.assertEqual(self.ask()["comments"][0]["state"], "Replied")

    def test_gh_failing_is_a_normal_answer(self):
        self.answers(("api user", Fails("gh: not logged in")))
        out = self.ask()
        self.assertIn("not logged in", out["unavailable"])
        self.assertEqual(out["comments"], [])

    def test_untrusted_text_is_flattened_and_cut(self):
        body = "<!-- pr-review:1 review=x finding=y -->  Check\n\n<b>this</b> " + "long " * 80
        self.scene([mine(1, "b.py", 50, body=body, html_url="https://evil.example/x")])
        row = self.ask()["comments"][0]
        self.assertLessEqual(len(row["excerpt"]), 140)
        self.assertTrue(row["excerpt"].startswith("Check <b>this</b> long"))
        self.assertNotIn("pr-review", row["excerpt"])
        self.assertEqual(row["url"], "https://github.com/acme/widgets/pull/7#discussion_r1", "a link that is not GitHub's is replaced")


class TestAsking(Base):
    def test_an_answer_is_kept_for_sixty_seconds(self):
        self.scene([mine(1, "a.py", 10)])
        self.ask()
        count = len(self.calls())
        self.clock[0] += 59
        self.ask()
        self.assertEqual(len(self.calls()), count)
        self.clock[0] += 2
        self.ask()
        self.assertGreater(len(self.calls()), count)

    def test_only_the_page_and_the_extension_may_ask(self):
        with self.assertRaises(HostError) as caught:
            self.ask(caller="sw")
        self.assertEqual(caught.exception.state, "not-allowed")
        with self.assertRaises(HostError) as bad:
            self.ask(pr="x")
        self.assertEqual(bad.exception.state, "bad-message")


class TestPatch(unittest.TestCase):
    def test_removed_lines_and_the_gap_before_an_added_line_are_marked(self):
        hunks = addressed.parse_patch("@@ -1,3 +1,4 @@\n a\n+b\n c\n-d\n")
        self.assertEqual(hunks[0]["marks"], [2, 3])

    def test_a_new_file_has_marks_from_line_zero(self):
        hunks = addressed.parse_patch("@@ -0,0 +1,2 @@\n+a\n+b\n")
        self.assertEqual(hunks[0]["marks"], [0, 0])
        self.assertIsNone(addressed.nearby_hunk(hunks, 10))


if __name__ == "__main__":
    unittest.main()
