"""The helper's Reviews-list requests (helper/ops/archive.py): all_reviews, archive and pr_state.

The reviews are written into a temporary reviews folder with the store. GitHub is a stand-in `gh` first on PATH: it answers
`gh pr view` from files and sends every other call to fixtures/stub-gh.py. Nothing leaves the machine."""
import json
import os
import stat
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))
sys.path.insert(0, str(HERE))

import ext_fixtures  # noqa: E402
import host as ext_host  # noqa: E402
from ops import archive, review_store  # noqa: E402

STUB = HERE.parent / "fixtures" / "stub-gh.py"
HEAD = "3f9c2a1b7d0e4c5a6b7c8d9e0f1a2b3c4d5e6f70"
MOVED = "9e8d7c6b5a49382716f5e4d3c2b1a09f8e7d6c5b"
IDS = {"a": "acme-widgets-42-20261220-100000", "b": "acme-widgets-43-20261220-110000", "c": "zeta-web-7-20261219-090000"}
GH = """#!/bin/sh
case "$1 $2" in
  "pr view")
    echo "$@" >> "$STUB_GH_DIR/prview.log"
    if [ -f "$STUB_GH_DIR/pr-$3.fail" ]; then echo "GraphQL: Could not resolve to a PullRequest" >&2; exit 1; fi
    cat "$STUB_GH_DIR/pr-$3.json"
    exit 0
    ;;
esac
exec %s %s "$@"
"""


def finding(fid, line=10):
    return {"id": fid, "rank": int(fid[1:]), "tier": "fix", "headline": "Headline " + fid, "path": "src/%s.ts" % fid, "line": line}


def comment(fid):
    return {"id": "c-" + fid, "finding": fid, "path": "src/%s.ts" % fid, "line": 10, "side": "RIGHT", "body": "Body of " + fid, "nitpick": False}


def review(owner, repo, number, created, head=HEAD, verdict="Request changes", findings=("f1", "f2")):
    return {"review_key": "%s/%s#%d@aaaa" % (owner, repo, number), "verdict": {"decision": verdict}, "created_at": created,
            "meta": {"owner": owner, "repo": repo, "pr": number, "head_sha": head},
            "findings": [finding(f) for f in findings], "comments": [comment(f) for f in findings]}


class Base(unittest.TestCase):
    def setUp(self):
        home = ext_fixtures.temp_home(self)
        root = home.parent
        self.runs = ext_fixtures.reviews_folder(home)
        self.state = ext_fixtures.state_folder(home)
        self.gh_dir = root / "gh"
        bin_dir = root / "bin"
        for d in (self.gh_dir, bin_dir):
            d.mkdir()
        ext_fixtures.put(home, review("acme", "widgets", 42, "2026-12-20T10:00:00Z"), IDS["a"])
        ext_fixtures.put(home, review("acme", "widgets", 43, "2026-12-20T11:00:00Z", verdict="Approve"), IDS["b"])
        ext_fixtures.put(home, review("zeta", "web", 7, "2026-12-19T09:00:00Z", head=MOVED), IDS["c"])
        self.root = root
        gh = bin_dir / "gh"
        gh.write_text(GH % (sys.executable, STUB))
        gh.chmod(gh.stat().st_mode | stat.S_IEXEC)
        os.environ.update(STUB_GH_DIR=str(self.gh_dir), PATH=str(bin_dir) + os.pathsep + os.environ["PATH"])
        self.pr(42, "OPEN", HEAD)
        self.pr(43, "MERGED", HEAD)
        self.pr(7, "OPEN", HEAD)
        (self.gh_dir / "viewer").write_text("reviewer")
        (self.gh_dir / "reviews").write_text(json.dumps({"id": 4242, "node_id": "PRR_mine", "state": "PENDING", "submitted_at": None,
                                                         "html_url": "", "body": "", "user": "reviewer"}) + "\n")

    def pr(self, number, state, head):
        (self.gh_dir / ("pr-%d.json" % number)).write_text(json.dumps({"state": state, "headRefOid": head}))

    def pending(self, key, findings):
        rows = [{"id": 900 + i, "node_id": "C_%d" % i, "path": "src/%s.ts" % f, "line": 10, "start_line": None, "side": "RIGHT",
                 "body": "Body of %s\n\n<!-- pr-review:1 review=%s finding=%s -->" % (f, key, f), "user": "reviewer"} for i, f in enumerate(findings)]
        (self.gh_dir / "reviewcomments").write_text("".join(json.dumps(r) + "\n" for r in rows))

    def views(self):
        try:
            return [line for line in (self.gh_dir / "prview.log").read_text().splitlines() if line.strip()]
        except OSError:
            return []

    def ask(self, op, caller="extension", **fields):
        return ext_host.answer(dict({"v": 2, "op": op, "caller": caller}, **fields))


class TestAllReviews(Base):
    def test_every_review_across_pull_requests_newest_first(self):
        got = self.ask("all_reviews")
        self.assertTrue(got["ok"], got)
        self.assertEqual([r["id"] for r in got["reviews"]], [IDS["b"], IDS["a"], IDS["c"]])
        first = got["reviews"][1]
        self.assertEqual((first["owner"], first["repo"], first["pr"], first["title"], first["verdict"], first["findings"], first["archived"]),
                         ("acme", "widgets", 42, "", "Request changes", 2, False))
        self.assertEqual(first["head_sha"], HEAD)
        self.assertEqual(got["total"], 3)

    def test_no_reviews_folder_is_an_empty_list(self):
        os.environ["HOME"] = str(self.root / "nowhere")
        self.assertEqual(self.ask("all_reviews")["reviews"], [])

    def test_a_github_page_may_not_list_every_review(self):
        for op in ("all_reviews", "archive", "pr_state"):
            got = self.ask(op, caller="github", review_ids=[IDS["a"]], archived=True)
            self.assertEqual((got["ok"], got["state"]), (False, "not-allowed"), op)
        self.assertEqual(self.ask("all_reviews", caller="")["state"], "not-allowed")


class TestArchive(Base):
    def test_archive_and_restore_write_the_flag_in_the_notes_file_only(self):
        review_file = self.runs / (IDS["a"] + ".json")
        before = review_file.read_bytes()
        got = self.ask("archive", review_ids=[IDS["a"]], archived=True)
        self.assertEqual((got["ok"], got["done"], got["failed"]), (True, [IDS["a"]], []))
        self.assertEqual(review_file.read_bytes(), before, "the review file is never rewritten")
        self.assertNotIn("archived", json.loads(review_file.read_text()))
        notes = json.loads((self.state / "notes" / (IDS["a"] + ".json")).read_text())
        self.assertIs(notes["archived"], True)
        rows = {r["id"]: r for r in self.ask("all_reviews")["reviews"]}
        self.assertTrue(rows[IDS["a"]]["archived"])
        self.assertFalse(rows[IDS["b"]]["archived"])
        back = self.ask("archive", review_ids=[IDS["a"]], archived=False)
        self.assertTrue(back["ok"])
        self.assertFalse((self.state / "notes" / (IDS["a"] + ".json")).exists(), "a notes file with nothing in it is removed")
        self.assertFalse({r["id"]: r for r in self.ask("all_reviews")["reviews"]}[IDS["a"]]["archived"])

    def test_restoring_keeps_the_notes(self):
        review_store().write_notes(IDS["a"], notes={"f1": "mine"})
        self.ask("archive", review_ids=[IDS["a"]], archived=True)
        self.ask("archive", review_ids=[IDS["a"]], archived=False)
        self.assertEqual(review_store().read_notes(IDS["a"])["notes"], {"f1": "mine"})

    def test_several_at_once_and_one_bad_id_does_not_stop_the_rest(self):
        got = self.ask("archive", review_ids=[IDS["a"], "no-such-review", IDS["b"]], archived=True)
        self.assertTrue(got["ok"])
        self.assertEqual(got["done"], [IDS["a"], IDS["b"]])
        self.assertEqual(got["failed"], [{"id": "no-such-review", "state": "review-missing"}])

    def test_only_bad_ids_fail_the_request(self):
        got = self.ask("archive", review_ids=["../etc"], archived=True)
        self.assertEqual((got["ok"], got["state"]), (False, "review-missing"))

    def test_a_file_that_is_not_a_review_cannot_hold_the_flag(self):
        (self.runs / "old-run").mkdir()
        (self.runs / "old-run" / "report.json").write_text("{}")
        self.assertEqual(self.ask("archive", review_ids=["old-run"], archived=True)["state"], "review-missing")

    def test_bad_fields(self):
        for fields in ({"archived": True}, {"review_ids": [], "archived": True}, {"review_ids": [1], "archived": True},
                       {"review_ids": [IDS["a"]]}, {"review_ids": [IDS["a"]], "archived": "yes"}, {"review_ids": "abc", "archived": True}):
            got = self.ask("archive", **fields)
            self.assertEqual((got["ok"], got["state"]), (False, "bad-message"), fields)


class TestPrState(Base):
    def test_state_and_head_come_from_gh_pr_view(self):
        self.pr(42, "OPEN", MOVED)
        got = self.ask("pr_state", review_ids=[IDS["a"], IDS["b"], IDS["c"]])
        self.assertTrue(got["ok"], got)
        states = got["states"]
        self.assertEqual((states[IDS["a"]]["state"], states[IDS["a"]]["head_sha"]), ("open", MOVED))
        self.assertEqual((states[IDS["b"]]["state"], states[IDS["b"]]["comments"]), ("merged", None))
        self.assertEqual(states[IDS["c"]]["state"], "open")
        self.assertTrue(any(v.startswith("pr view 42 -R acme/widgets --json") for v in self.views()), self.views())

    def test_closed(self):
        self.pr(43, "CLOSED", HEAD)
        self.assertEqual(self.ask("pr_state", review_ids=[IDS["b"]])["states"][IDS["b"]]["state"], "closed")

    def test_comments_added_and_not_added(self):
        self.pending("acme/widgets#42@aaaa", ["f1"])
        got = self.ask("pr_state", review_ids=[IDS["a"]])["states"][IDS["a"]]
        self.assertEqual(got["comments"], {"total": 2, "added": 1, "submitted": False})
        self.pending("acme/widgets#42@aaaa", ["f1", "f2"])
        os.remove(self.state / archive.CACHE_FILE)
        self.assertEqual(self.ask("pr_state", review_ids=[IDS["a"]])["states"][IDS["a"]]["comments"]["added"], 2)

    def test_a_marker_of_another_review_counts_for_nothing(self):
        self.pending("acme/widgets#99@bbbb", ["f1", "f2"])
        self.assertEqual(self.ask("pr_state", review_ids=[IDS["a"]])["states"][IDS["a"]]["comments"]["added"], 0)

    def test_a_submitted_review_is_noticed(self):
        (self.gh_dir / "reviews").write_text(json.dumps({"id": 1, "node_id": "x", "state": "COMMENTED", "submitted_at": "2026-12-20T12:00:00Z",
                                                         "html_url": "", "body": "", "user": "reviewer"}) + "\n")
        self.assertTrue(self.ask("pr_state", review_ids=[IDS["a"]])["states"][IDS["a"]]["comments"]["submitted"])

    def test_an_answer_is_kept_for_60_seconds_across_helper_processes(self):
        self.ask("pr_state", review_ids=[IDS["a"], IDS["b"]])
        self.assertEqual(len(self.views()), 2)
        again = self.ask("pr_state", review_ids=[IDS["a"], IDS["b"]])
        self.assertEqual(len(self.views()), 2, "the second answer came from the cache file")
        self.assertEqual(again["states"][IDS["b"]]["state"], "merged")
        cache = json.loads((self.state / archive.CACHE_FILE).read_text())
        for entry in cache.values():
            entry["at"] -= 61
        (self.state / archive.CACHE_FILE).write_text(json.dumps(cache))
        self.ask("pr_state", review_ids=[IDS["a"], IDS["b"]])
        self.assertEqual(len(self.views()), 4, "after 60 seconds gh is asked again")

    def test_gh_failing_is_an_error_on_that_review_not_on_the_request(self):
        (self.gh_dir / "pr-7.fail").write_text("")
        got = self.ask("pr_state", review_ids=[IDS["a"], IDS["c"]])
        self.assertTrue(got["ok"])
        self.assertEqual(got["states"][IDS["c"]]["state"], "unknown")
        self.assertIn("Could not resolve", got["states"][IDS["c"]]["error"])
        self.assertEqual(got["states"][IDS["a"]]["state"], "open")

    def test_an_unknown_review_and_at_most_20_per_request(self):
        got = self.ask("pr_state", review_ids=["gone"])["states"]["gone"]
        self.assertEqual((got["state"], got["error"]), ("unknown", "The review is gone."))
        many = self.ask("pr_state", review_ids=["x%d" % i for i in range(30)])
        self.assertEqual(len(many["states"]), 20)

    def test_the_request_asks_no_model(self):
        source = (HERE.parent.parent / "helper" / "ops" / "archive.py").read_text().lower()
        self.assertNotIn("anthropic", source)
        self.assertNotIn("claude ", source)


if __name__ == "__main__":
    unittest.main()
