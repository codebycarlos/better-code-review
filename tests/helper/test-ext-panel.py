"""The side panel's cards: list_reviews with `board` (helper/ops/reviews.py), over review files of the test's own and a stand-in gh."""
import json
import os
import sys
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))
sys.path.insert(0, str(HERE))

import ext_fixtures  # noqa: E402
from ops import HostError, reviews, start  # noqa: E402

HEAD = "a" * 40
NEWER = "b" * 40
WHEN = "2026-12-20T10:00:00Z"
# The stand-in gh: it logs each call, then prints `answer`, or fails with `error` on stderr.
GH = """#!/bin/sh
echo "$@" >> "$GH_DIR/calls"
[ -f "$GH_DIR/error" ] && { cat "$GH_DIR/error" >&2; exit 1; }
cat "$GH_DIR/answer"
"""


def pull(state="OPEN", author="sam", head=HEAD, mine=(), commits=(HEAD,), threads=(), decision=""):
    return {"title": "Add the cache", "state": state, "isDraft": False, "headRefOid": head, "mergedAt": WHEN if state == "MERGED" else None,
            "closedAt": WHEN if state == "CLOSED" else None, "updatedAt": WHEN, "reviewDecision": decision, "author": {"login": author},
            "reviews": {"nodes": list(mine)}, "commits": {"nodes": [{"commit": {"oid": o}} for o in commits]},
            "reviewThreads": {"nodes": list(threads)}}


def review(state, commit=HEAD, comments=0, login="me"):
    return {"state": state, "submittedAt": None if state == "PENDING" else WHEN, "author": {"login": login},
            "commit": {"oid": commit}, "comments": {"totalCount": comments}}


def thread(first, last, resolved=False):
    one = lambda who: {"nodes": [{"createdAt": WHEN, "author": {"login": who}}]}
    return {"isResolved": resolved, "first": one(first), "last": one(last)}


class TestBoard(unittest.TestCase):
    def setUp(self):
        self.home = ext_fixtures.temp_home(self)
        self.gh = self.home.parent / "gh"
        self.gh.mkdir()
        (self.gh / "gh").write_text(GH)
        os.chmod(self.gh / "gh", 0o755)
        os.environ.update(GH_DIR=str(self.gh), PATH=str(self.gh) + os.pathsep + "/usr/bin:/bin")

    def save(self, number=7, stamp="100000", repo="widgets", **kw):
        report = {"meta": {"owner": "acme", "repo": repo, "pr": number, "head_sha": HEAD}, "created_at": WHEN,
                  "findings": [{"id": "f1", "headline": "A title", "path": "src/a.ts", "line": 3}]}
        ext_fixtures.put(self.home, dict(report, **kw), "acme-%s-%d-20261220-%s" % (repo, number, stamp))

    def github(self, *pulls):
        data = {"viewer": {"login": "me"}}
        data.update({"p%d" % i: {"pullRequest": p} for i, p in enumerate(pulls)})
        (self.gh / "answer").write_text(json.dumps({"data": data}))

    def ask(self, caller="extension", **kw):
        return reviews.list_reviews(dict({"v": 2, "caller": caller, "board": True}, **kw))

    def calls(self):
        path = self.gh / "calls"
        return path.read_text().count("api graphql") if path.exists() else 0

    def one(self, data):
        self.save()
        self.github(data)
        card = self.ask()["cards"][0]
        return card["group"], card["headline"], card["detail"]

    def test_only_the_extension_may_ask(self):
        with self.assertRaises(HostError):
            self.ask(caller="github")

    def test_nothing_reviewed_reads_nothing(self):
        reply = self.ask()
        self.assertEqual((reply["cards"], reply["error"], self.calls()), ([], "", 0))
        self.assertTrue(reply["checked_at"])

    def test_two_reviews_of_one_pull_request_give_one_card(self):
        self.save(stamp="100000")
        self.save(stamp="110000")
        self.github(pull())
        cards = self.ask()["cards"]
        self.assertEqual([(c["owner"], c["repo"], c["pr"], c["title"]) for c in cards], [("acme", "widgets", 7, "Add the cache")])

    def test_merged_goes_to_done(self):
        self.assertEqual(self.one(pull("MERGED", mine=[review("PENDING", comments=2)])), ("done", "Merged", "Merged"))

    def test_closed_goes_to_done(self):
        self.assertEqual(self.one(pull("CLOSED"))[:2], ("done", "Closed without merging"))

    def test_pending_comments(self):
        self.assertEqual(self.one(pull(mine=[review("PENDING", comments=20)])), ("turn", "20 pending comments", "Not submitted yet"))

    def test_commits_since_your_review(self):
        got = self.one(pull(head=NEWER, mine=[review("CHANGES_REQUESTED")], commits=(HEAD, "c" * 40, NEWER)))
        self.assertEqual(got, ("turn", "Author pushed 2 commits", "Since your review,"))

    def test_a_force_push_has_no_count(self):
        got = self.one(pull(head=NEWER, mine=[review("COMMENTED")], commits=(NEWER,)))
        self.assertEqual(got[1], "Author pushed new commits")

    def test_your_pull_request_with_comments_to_answer(self):
        got = self.one(pull(author="me", threads=[thread("ann", "ann"), thread("bo", "bo"), thread("cy", "me"), thread("di", "di", True)]))
        self.assertEqual(got, ("turn", "2 comments need a reply", "From 2 reviewers"))

    def test_replies_to_your_comments(self):
        got = self.one(pull(mine=[review("COMMENTED")], threads=[thread("me", "sam"), thread("bo", "sam")]))
        self.assertEqual(got[:2], ("turn", "1 reply to your comments"))

    def test_waiting_for_the_author_after_a_later_comment(self):
        got = self.one(pull(mine=[review("CHANGES_REQUESTED"), review("COMMENTED")]))
        self.assertEqual(got, ("waiting", "Waiting for the author", "You requested changes"))

    def test_approved_is_done(self):
        self.assertEqual(self.one(pull(mine=[review("APPROVED")]))[:2], ("done", "You approved"))

    def test_an_ai_review_nothing_sent_from(self):
        self.assertEqual(self.one(pull()), ("turn", "AI review ready", "Nothing sent by you yet"))

    def test_a_partial_review_is_not_called_ready(self):
        self.save()
        for path in ext_fixtures.reviews_folder(self.home).glob("*.json"):
            path.write_text(json.dumps(dict(json.loads(path.read_text()), checks=[{"name": "Tests", "state": "failed"}])))
        self.github(pull())
        card = self.ask()["cards"][0]
        self.assertEqual((card["headline"], card["detail"]), ("Reviewed, but not every check ran", "Tests"))

    def record(self, **kw):
        os.makedirs(start.folder(), exist_ok=True)
        record = dict({"owner": "acme", "repo": "widgets", "pr": 7, "name": "acme-widgets-7-20261221-100000", "state": "ended",
                       "exit_code": 1, "answer": "Ran out of AI plan usage", "started_at": "2026-12-21T10:00:00Z",
                       "finished_at": "2026-12-21T10:01:00Z", "pid": os.getpid()}, **kw)
        Path(start.record_path("acme-widgets-7")).write_text(json.dumps(record))

    def test_a_failed_run_with_no_review_file(self):
        self.record()
        self.github(pull())
        card = self.ask()["cards"][0]
        self.assertEqual((card["group"], card["headline"], card["detail"]), ("turn", "The AI review failed", "Ran out of AI plan usage"))

    def test_a_running_review_waits(self):
        self.record(state="running", started_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
        self.github(pull())
        card = self.ask()["cards"][0]
        self.assertEqual((card["group"], card["headline"]), ("waiting", "AI review running"))

    def test_a_cancelled_run_alone_has_no_card(self):
        self.record(state="cancelled")
        self.github(pull())
        self.assertEqual(self.ask()["cards"], [])

    def test_one_query_for_many_and_the_answer_is_cached(self):
        for number in (1, 2, 3):
            self.save(number)
        self.github(pull(), pull(), pull())
        self.ask()
        self.ask()
        self.ask(fresh=True)
        self.assertEqual(self.calls(), 1)

    def age_cache(self, seconds):
        path = self.home / ".local/state/ai-pr-review" / reviews.BOARD_CACHE
        data = json.loads(path.read_text())
        for entry in data.values():
            entry["at"] -= seconds
        path.write_text(json.dumps(data))

    def test_offline_keeps_the_old_cards_and_their_age(self):
        self.save()
        self.github(pull(mine=[review("PENDING", comments=1)]))
        first = self.ask()
        self.age_cache(720)
        (self.gh / "error").write_text("error connecting to api.github.com\n")
        reply = self.ask()
        self.assertEqual(reply["error"], "offline")
        self.assertEqual(reply["cards"][0]["headline"], "1 pending comment")
        self.assertLess(reply["checked_at"], first["checked_at"])

    def test_a_merged_pull_request_is_not_read_again(self):
        self.save()
        self.github(pull("MERGED"))
        self.ask()
        self.age_cache(9999)
        self.ask(fresh=True)
        self.assertEqual(self.calls(), 1)

    def test_signed_out_and_no_gh(self):
        self.save()
        (self.gh / "error").write_text("To get started with GitHub CLI, please run:  gh auth login\n")
        reply = self.ask()
        self.assertEqual((reply["error"], reply["checked_at"], reply["cards"][0]["headline"]), ("signed-out", "", "Not checked on GitHub yet"))
        os.remove(self.gh / "gh")
        os.environ["PATH"] = str(self.gh)
        start_path, start.search_path = start.search_path, lambda: str(self.gh)
        self.addCleanup(setattr, start, "search_path", start_path)
        self.assertEqual(self.ask()["error"], "no-gh")

    def test_one_repository_that_is_gone_does_not_stop_the_rest(self):
        self.save(1)
        self.save(2, repo="gone")
        script = GH.replace('cat "$GH_DIR/answer"', 'case "$*" in *gone*) echo "gh: Could not resolve to a Repository" >&2; exit 1;; esac\ncat "$GH_DIR/answer"')
        (self.gh / "gh").write_text(script)
        self.github(pull())
        reply = self.ask()
        self.assertEqual(reply["error"], "")
        self.assertEqual(sorted(c["headline"] for c in reply["cards"]), ["AI review ready", "Not checked on GitHub yet"])


if __name__ == "__main__":
    unittest.main()
