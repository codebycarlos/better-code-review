"""helper/ops/threads.py: every comment of a pull request, and Delete all AI comments. GitHub is a fake `gh`."""
import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))

from ops import HostError, comments as pending_ops, store, threads  # noqa: E402

MARK = "<!-- pr-review:1 review=rev-1 finding=%s match=k -->"

FAKE = r'''#!/usr/bin/env python3
import json, sys
state = json.load(open(%r))
args = sys.argv[1:]
open(%r, "a").write(json.dumps(args) + "\n")
if state.get("fail"):
    sys.stderr.write("offline\n"); sys.exit(1)
fields = dict(a.split("=", 1) for a in args if "=" in a and not a.startswith("."))
query = fields.get("query", "")
pending = [c for c in state["comments"] if c["pending"]]
def node(c):
    return {"id": c["node"], "databaseId": c["id"], "body": c["body"], "author": {"login": c["user"]},
            "pullRequestReview": {"state": "PENDING" if c["pending"] else "COMMENTED"}}
if args[:2] == ["api", "user"]:
    print("ada")
elif len(args) > 2 and args[2].endswith("/reviews"):
    print(json.dumps({"id": 9, "node_id": "PRR_9", "state": "PENDING", "user": "ada"}))
elif len(args) > 2 and "/reviews/9/comments" in args[2]:
    for c in pending:
        print(json.dumps({"id": c["id"], "node_id": c["node"], "path": "a.py", "line": 1, "body": c["body"], "user": c["user"]}))
elif "reviewThreads" in query:
    page = 1 if fields.get("after") else 0
    mine = state["comments"][page:page + 1] if state.get("paged") else state["comments"]
    more = bool(state.get("paged")) and page == 0
    nodes = [{"id": "T" + c["node"], "isResolved": c.get("resolved", False), "isOutdated": c.get("outdated", False), "path": "a.py", "line": None if c.get("moved") else 4, "originalLine": 4, "diffSide": "RIGHT",
              "subjectType": "LINE", "comments": {"nodes": [node(c)]}} for c in mine]
    print(json.dumps({"data": {"viewer": {"login": "ada"}, "repository": {"pullRequest": {"state": "OPEN", "author": {"login": "bo"},
          "reviewThreads": {"pageInfo": {"hasNextPage": more, "endCursor": "c1"}, "nodes": nodes}}}}}))
elif "comments(first:100,after" in query:
    print(json.dumps({"data": {"repository": {"pullRequest": {"comments": {"pageInfo": {"hasNextPage": False}, "nodes":
          [{"id": "IC_1", "databaseId": 50, "body": "a general word", "author": {"login": "bo"}}]}}}}}))
elif "deletePullRequestReviewComment" in query:
    if fields["id"] in state.get("refuse", []):
        sys.stderr.write("refused\n"); sys.exit(1)
    print("{}")
elif "node(id:$id)" in query:
    c = [c for c in state["comments"] if c["node"] == fields["id"]][0]
    body = state.get("edited_since", {}).get(c["node"], c["body"])
    print(json.dumps({"data": {"viewer": {"login": "ada"}, "node": {"body": body, "author": {"login": c["user"]},
          "pullRequestReview": {"state": "PENDING" if c["pending"] else "COMMENTED"}}}}))
else:
    sys.stderr.write("unexpected %%s\n" %% args); sys.exit(2)
'''


def comment(n, body, pending=True, user="ada"):
    return {"id": n, "node": "PRRC_%d" % n, "body": body, "pending": pending, "user": user}


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        old = os.environ.copy()
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
        os.environ["HOME"] = str(self.root)
        os.environ["PATH"] = str(self.root) + os.pathsep + os.environ["PATH"]
        self.calls = self.root / "calls.txt"
        self.state = self.root / "state.json"
        gh = self.root / "gh"
        gh.write_text(FAKE % (str(self.state), str(self.calls)))
        gh.chmod(gh.stat().st_mode | stat.S_IEXEC)
        pending_ops._cache.clear()
        self.world([])

    def world(self, comments, **more):
        self.state.write_text(json.dumps(dict(more, comments=comments)))

    def ask(self, op, **fields):
        return threads.OPS[op](dict({"v": 2, "caller": "github", "owner": "acme", "repo": "widgets", "pr": "7"}, **fields))

    def deleted(self):
        if not self.calls.exists():
            return []
        return [a.split("=", 1)[1] for line in self.calls.read_text().splitlines() if "deletePullRequestReviewComment" in line
                for a in json.loads(line) if a.startswith("id=")]


class Reading(Base):
    def test_every_page_and_the_comments_with_no_line(self):
        self.world([comment(1, "one\n\n" + MARK % "f1"), comment(2, "two", pending=False, user="bo")], paged=True)
        found = self.ask("pr_comments")
        self.assertEqual([c["node_id"] for c in found["comments"]], ["PRRC_1", "PRRC_2", "IC_1"])
        first = found["comments"][0]
        self.assertEqual((first["body"], first["ai"], first["finding"], first["pending"], first["mine"]), ("one", True, "f1", True, True))
        self.assertEqual((found["viewer"], found["author"], found["state"]), ("ada", "bo", "open"))

    def test_a_line_from_an_earlier_commit_says_so(self):
        self.world([dict(comment(1, "one"), moved=True), comment(2, "two")])
        found = self.ask("pr_comments")["comments"]
        self.assertEqual([(c["line"], c["earlier"]) for c in found[:2]], [(4, True), (4, False)])

    def test_a_thread_says_whether_it_is_outdated(self):
        self.world([dict(comment(1, "one"), outdated=True), comment(2, "two")])
        found = self.ask("pr_comments")["comments"]
        self.assertEqual([c["outdated"] for c in found], [True, False, False])

    def test_a_thread_says_whether_it_is_resolved(self):
        self.world([dict(comment(1, "one"), resolved=True), comment(2, "two")])
        found = self.ask("pr_comments")["comments"]
        self.assertEqual([c["resolved"] for c in found], [True, False, False])

    def test_with_github_unreadable_it_says_so(self):
        self.world([], fail=True)
        found = self.ask("pr_comments")
        self.assertIn("offline", found["unavailable"])
        self.assertNotIn("data", found)


class Sizes(Base):
    def test_hunks_do_not_push_bodies_out_and_a_cut_is_said(self):
        rows = [{"body": "b" * 100, "hunk": "h" * threads.BODIES_MAX_BYTES} for _ in range(2)]
        self.assertEqual(threads.fit(rows), 0)
        self.assertEqual([("body" in r, "hunk" in r) for r in rows], [(True, False), (True, False)])
        rows = [{"body": "b" * threads.BODIES_MAX_BYTES}, {"body": "c"}]
        self.assertEqual(threads.fit(rows), 1)
        self.assertTrue(rows[1]["body_cut"])

    def test_the_reviewers_own_review_key_is_the_one_matched(self):
        store.reviews_folder().mkdir(parents=True)
        (store.reviews_folder() / "acme-widgets-7-20260101.json").write_text(json.dumps({
            "format": 1, "id": "plugin:key-1", "pr": "https://github.com/acme/widgets/pull/7", "head_sha": "a" * 40,
            "created_at": "2026-01-01T00:00:00Z", "state": "done", "findings": [{"id": "f1", "body": "words"}]}))
        self.world([comment(1, "words\n\n<!-- pr-review:1 review=plugin:key-1 finding=f1 match=k -->")])
        self.assertEqual(self.ask("delete_ai"), {"ids": ["PRRC_1"], "kept": 0})


class DeleteAll(Base):
    def setUp(self):
        Base.setUp(self)
        self.save("acme-widgets-7-20260101", {"f1": "first words", "f2": "second words", "f3": "third words", "f4": "a small thing"})
        self.all = [comment(1, "first words\n\n" + MARK % "f1"), comment(2, "I changed this\n\n" + MARK % "f2"),
                    comment(3, "typed by me"), comment(4, "a small thing\n\n" + MARK % "f4")]
        self.world(self.all)

    def save(self, name, bodies, pr=7, rid="rev-1"):
        folder = store.reviews_folder()
        folder.mkdir(parents=True, exist_ok=True)
        (folder / (name + ".json")).write_text(json.dumps({
            "format": 1, "id": rid, "pr": "https://github.com/acme/widgets/pull/%d" % pr, "head_sha": "a" * 40,
            "created_at": "2026-01-01T00:00:00Z", "state": "done", "findings": [{"id": k, "body": v} for k, v in bodies.items()]}))

    def test_a_review_of_another_pull_request_with_the_same_id_is_not_read(self):
        self.save("acme-widgets-7-20260101", {}, pr=8)
        self.assertEqual(self.ask("delete_ai"), {"ids": [], "kept": 3})

    def test_a_marker_typed_by_somebody_else_is_not_an_ai_comment(self):
        self.world([comment(1, "theirs\n\n" + MARK % "f1", pending=False, user="bo")])
        first = self.ask("pr_comments")["comments"][0]
        self.assertEqual((first["ai"], "finding" in first), (False, False))

    def test_a_comment_submitted_after_the_list_was_read_is_not_deleted(self):
        real = threads.gc.read_pending
        self.addCleanup(setattr, threads.gc, "read_pending", real)

        def then_submit(slug, pr):
            out = real(slug, pr)
            self.world([dict(c, pending=False) for c in self.all])
            return out
        threads.gc.read_pending = then_submit
        out = self.ask("delete_ai", ids=["PRRC_1"])
        self.assertEqual((out["deleted"], out["failed"], self.deleted()), (0, ["PRRC_1"], []))

    def test_the_count_leaves_out_typed_and_edited_comments_and_writes_nothing(self):
        self.assertEqual(self.ask("delete_ai"), {"ids": ["PRRC_1", "PRRC_4"], "kept": 1})
        self.assertEqual(self.deleted(), [])

    def test_only_the_confirmed_unedited_ai_comments_are_deleted_and_nothing_is_submitted(self):
        out = self.ask("delete_ai", ids=["PRRC_1", "PRRC_2", "PRRC_3", "PRRC_4"])
        self.assertEqual(out, {"deleted": 2, "failed": [], "kept": 1})
        self.assertEqual(self.deleted(), ["PRRC_1", "PRRC_4"])
        self.assertNotIn("submit", self.calls.read_text().lower())

    def test_an_edit_made_after_the_count_keeps_the_comment(self):
        self.world(self.all, edited_since={"PRRC_1": "new words\n\n" + MARK % "f1"})
        out = self.ask("delete_ai", ids=["PRRC_1", "PRRC_4"])
        self.assertEqual((out["deleted"], self.deleted()), (1, ["PRRC_4"]))

    def test_what_github_refuses_is_reported(self):
        self.world(self.all, refuse=["PRRC_1"])
        self.assertEqual(self.ask("delete_ai", ids=["PRRC_1", "PRRC_4"])["failed"], ["PRRC_1"])

    def test_without_the_saved_review_every_ai_comment_is_kept(self):
        (store.reviews_folder() / "acme-widgets-7-20260101.json").unlink()
        self.assertEqual(self.ask("delete_ai"), {"ids": [], "kept": 3})


if __name__ == "__main__":
    unittest.main()
