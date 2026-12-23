"""The helper the Chrome extension talks to (helper/host.py): hello, list_reviews, get_review.

The helper runs as a child process speaking Chrome's framing (4-byte length, JSON). Reviews are files in the shared
format under a temporary HOME; nothing touches the real one or a Chrome profile.
"""
import json
import os
import shutil
import struct
import subprocess
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import ext_fixtures  # noqa: E402

PLUGIN = HERE.parent.parent
HOST = PLUGIN / "helper" / "host.py"
FIXTURE = HERE.parent / "fixtures" / "extension" / "runs"
REVIEW, OLDER = "vite-18185-review", "vite-18185-older"
HEAD = "f91b5d1f83bb05592c8b974d5ddbff3f500dbaca"
WHO = {"owner": "vitejs", "repo": "vite", "pr": "18185"}
FINDING_KEYS = {"id", "rank", "path", "line", "start_line", "side", "tier", "nitpick", "severity", "headline", "body", "quote", "kind", "types", "ticket_status",
                "rule_id", "section", "rule_title", "convention", "convention_text", "convention_why", "evidence", "reason", "basis",
                "verifier_outcome", "verifier_reason", "group"}


def frame(obj):
    data = obj if isinstance(obj, bytes) else json.dumps(obj).encode()
    return struct.pack("<I", len(data)) + data


def unframe(raw):
    out, i = [], 0
    while i < len(raw):
        n = struct.unpack("<I", raw[i:i + 4])[0]
        out.append(json.loads(raw[i + 4:i + 4 + n]))
        i += 4 + n
    return out


class HostCase(unittest.TestCase):
    def setUp(self):
        self.home = ext_fixtures.temp_home(self)
        os.environ.pop("REVIEW_EXT_PAGE_BYTES", None)
        self.env = dict(os.environ)
        self.runs = ext_fixtures.reviews_folder(self.home)
        ext_fixtures.put_run(self.home, FIXTURE / OLDER, created="2026-12-19T10:00:00Z")
        ext_fixtures.put_run(self.home, FIXTURE / REVIEW)

    def file(self, rid=REVIEW):
        return self.runs / (rid + ".json")

    def talk(self, *messages, raw=None, env=None):
        data = raw if raw is not None else b"".join(frame(dict({"v": 2, "caller": "extension"}, **m)) for m in messages)
        done = subprocess.run([sys.executable, "-I", str(HOST)], input=data, capture_output=True, env=env or self.env, timeout=30)
        self.assertEqual(done.stderr, b"", done.stderr.decode())
        return unframe(done.stdout), done.returncode

    def ask(self, op, **fields):
        replies, code = self.talk(dict(op=op, **fields))
        self.assertEqual((code, len(replies)), (0, 1))
        return replies[0]

    def review(self, change, rid=REVIEW):
        review = json.loads(self.file(rid).read_text())
        change(review)
        self.file(rid).write_text(json.dumps(review))


class TestHello(HostCase):
    def test_names_the_protocol_version_and_tools(self):
        reply = self.ask("hello")
        self.assertEqual((reply["ok"], reply["protocol"]), (True, 2))
        self.assertEqual(reply["extension_version"], json.loads((PLUGIN / "extension" / "manifest.json").read_text())["version"])
        self.assertEqual(set(reply["tools"]), {"gh", "python3"})
        self.assertEqual(reply["commands"], "missing")
        self.assertTrue(all(isinstance(v, bool) for v in reply["tools"].values()))


class TestList(HostCase):
    def test_finds_the_reviews_of_that_pr_only(self):
        reply = self.ask("list_reviews", **WHO)
        by_id = {r["id"]: r for r in reply["reviews"]}
        self.assertEqual(sorted(by_id), [OLDER, REVIEW])
        self.assertEqual(by_id[REVIEW]["head_sha"], HEAD)
        self.assertGreater(by_id[REVIEW]["created_at"], by_id[OLDER]["created_at"])
        self.assertEqual(self.ask("list_reviews", owner="vitejs", repo="vite", pr="1")["reviews"], [])
        self.assertEqual(self.ask("list_reviews", owner="x", repo="vite", pr="18185")["reviews"], [])

    def test_no_reviews_folder_is_an_empty_list(self):
        shutil.rmtree(self.runs)
        self.assertEqual(self.ask("list_reviews", **WHO), {"v": 2, "ok": True, "reviews": [], "pick": "", "pick_matches_head": False})

    def test_a_symlink_or_a_bad_file_is_skipped(self):
        os.symlink(self.file(), self.runs / "link.json")
        (self.runs / "broken.json").write_text("{nope")
        self.assertEqual(sorted(r["id"] for r in self.ask("list_reviews", **WHO)["reviews"]), [OLDER, REVIEW])

    def test_an_old_run_folder_is_not_read(self):
        shutil.copytree(FIXTURE / REVIEW, self.runs / "vite-18185-folder")
        self.assertEqual(len(self.ask("list_reviews", **WHO)["reviews"]), 2)


PICK_HEAD, OTHER_HEAD = "1" * 40, "2" * 40
PICK_WHO = {"owner": "acme", "repo": "widgets", "pr": "42"}


class TestPick(HostCase):
    """list_reviews names the review to show: the newest finished one made at the commit on the page."""

    def put(self, rid, created, head=PICK_HEAD, state="done"):
        ext_fixtures.put(self.home, {"created_at": created, "review_key": "acme/widgets#42@" + rid,
                                     "meta": {"owner": "acme", "repo": "widgets", "pr": 42, "head_sha": head},
                                     "findings": [{"id": "f1", "headline": "H", "path": "src/a.ts", "line": 3}]}, rid)
        self.review(lambda r: r.update(state=state), rid)

    def picked(self, head=PICK_HEAD):
        reply = self.ask("list_reviews", head=head, **PICK_WHO)
        return reply["pick"], reply["pick_matches_head"]

    def test_the_newest_finished_review_of_the_commit_wins(self):
        self.put("early", "2026-12-20T01:00:00Z")
        self.put("late", "2026-12-20T02:00:00Z")
        self.put("broke", "2026-12-20T03:00:00Z", state="failed")
        self.put("other-commit", "2026-12-20T04:00:00Z", head=OTHER_HEAD)
        self.assertEqual(self.picked(), ("late", True))
        self.assertEqual(self.picked(OTHER_HEAD), ("other-commit", True))

    def test_with_no_review_of_that_commit_the_newest_finished_one_is_named(self):
        self.put("old", "2026-12-18T01:00:00Z", head=OTHER_HEAD)
        self.put("new", "2026-12-20T01:00:00Z")
        for head in ("3" * 40, "", "not-a-sha", 7):
            self.assertEqual(self.picked(head), ("new", False), head)

    def test_no_review_names_none(self):
        self.assertEqual(self.picked(), ("", False))

    def test_the_status_of_the_row_names_the_same_review(self):
        self.put("full", "2026-12-20T01:00:00Z")
        self.put("broke", "2026-12-20T02:00:00Z", state="failed")
        status = self.ask("review_status", head=PICK_HEAD, caller="github", **PICK_WHO)
        self.assertEqual((status["review"]["id"], status["review"]["matches_head"]), ("full", True))


class TestGetReview(HostCase):
    def test_findings_carry_what_a_thread_needs_and_nothing_else(self):
        reply = self.ask("get_review", review_id=REVIEW)
        self.assertTrue(reply["ok"])
        self.assertEqual((reply["review"]["head_sha"], reply["verdict"]["decision"], reply["next"], reply["total"]), (HEAD, "Comment", None, 10))
        by_id = {f["id"]: f for f in reply["findings"]}
        f2 = by_id["f2"]
        self.assertEqual((f2["start_line"], f2["line"], f2["side"]), (1, 4, "RIGHT"))
        self.assertEqual(by_id["f3"]["side"], "LEFT")
        self.assertIsNone(by_id["f8"]["line"])
        self.assertIn("Check the result", by_id["f1"]["body"])
        self.assertEqual(by_id["f5"]["convention"], "Explicit return types everywhere")
        self.assertEqual(set(f2), FINDING_KEYS)
        self.assertNotIn("decisions", reply)
        self.assertEqual(set(reply["review"]), {"id", "key", "head_sha", "base_sha", "title", "created_at", "summary", "parts", "restored"})
        self.assertEqual((reply["review"]["parts"], reply["review"]["restored"], reply["review"]["base_sha"]), ([], False, ""))

    def test_the_summary_the_verdict_and_the_rule_text_are_sent(self):
        def fill(review):
            review.update(summary="Six findings, all small.", verdict="request_changes")
            review["findings"][0]["convention"] = {"title": "Log through the scoped logger", "text": "Every log goes through it. " * 100}
        self.review(fill)
        reply = self.ask("get_review", review_id=REVIEW)
        self.assertEqual((reply["review"]["summary"], reply["verdict"]["decision"]), ("Six findings, all small.", "Request changes"))
        one = reply["findings"][0]
        self.assertEqual((one["convention"], len(one["convention_text"])), ("Log through the scoped logger", 1200))

    def test_reading_writes_nothing(self):
        before = {p.name: p.read_bytes() for p in self.runs.iterdir()}
        self.ask("get_review", review_id=REVIEW)
        self.ask("list_reviews", **WHO)
        self.assertEqual({p.name: p.read_bytes() for p in self.runs.iterdir()}, before)

    def test_the_first_page_carries_the_unread_files_and_later_pages_none(self):
        self.review(lambda r: r.update(files={"total": 2, "not_read": [{"path": "b.lock", "why": "a lockfile"}]}))
        first = self.ask("get_review", review_id=REVIEW)
        self.assertEqual(first["coverage"], [{"path": "b.lock", "read": False, "reason_not_read": "a lockfile"}])
        self.assertNotIn("coverage", self.ask("get_review", review_id=REVIEW, offset=3))
        self.review(lambda r: r.pop("files"))
        self.assertNotIn("coverage", self.ask("get_review", review_id=REVIEW))

    def test_paging_covers_every_finding_once(self):
        env = dict(self.env, REVIEW_EXT_PAGE_BYTES="900")
        seen, offset, pages = [], 0, 0
        while offset is not None:
            reply = self.talk(dict(op="get_review", review_id=REVIEW, offset=offset), env=env)[0][0]
            self.assertTrue(reply["ok"], reply)
            seen += [f["id"] for f in reply["findings"]]
            offset, pages = reply["next"], pages + 1
            self.assertLess(pages, 20)
        self.assertGreater(pages, 2)
        self.assertEqual(seen, ["f%d" % i for i in range(1, 11)])

    def test_a_huge_review_pages_inside_chromes_1mb_limit(self):
        def grow(review):
            big = review["findings"][0]
            review["findings"] = [dict(big, id="g%d" % i, body="b" * 9000) for i in range(400)]
        self.review(grow)
        offset, total, pages = 0, 0, 0
        while offset is not None:
            reply = self.ask("get_review", review_id=REVIEW, offset=offset)
            self.assertLess(len(json.dumps(reply)), 700000)
            total += len(reply["findings"])
            offset, pages = reply["next"], pages + 1
        self.assertEqual(total, 400)
        self.assertGreater(pages, 1)

    def test_text_is_cut_and_the_diff_is_never_returned(self):
        def change(review):
            review["diff"] = "SECRET-DIFF-LINE " * 1000
            review["findings"][0]["title"] = "x" * 5000
        self.review(change)
        (self.runs / "pr.diff").write_text("SECRET-DIFF-LINE")
        replies, _ = self.talk(dict(op="get_review", review_id=REVIEW))
        self.assertNotIn("SECRET-DIFF-LINE", json.dumps(replies))
        self.assertLessEqual(len(replies[0]["findings"][0]["headline"]), 300)

    def test_a_finding_with_no_file_is_still_listed(self):
        self.review(lambda r: [r["findings"][0].pop(key, None) for key in ("path", "line", "start_line", "side")])
        reply = self.ask("get_review", review_id=REVIEW)
        self.assertEqual((len(reply["findings"]), reply["left_out"], reply["total"]), (10, 0, 10))

    def test_a_finding_with_a_mistake_is_counted(self):
        self.review(lambda r: r["findings"][0].pop("path"))
        reply = self.ask("get_review", review_id=REVIEW)
        self.assertEqual((len(reply["findings"]), reply["left_out"], reply["total"]), (9, 1, 9))


KEY = "vitejs/vite#18185@f91b5d1f83bb"
STUB = HERE.parent / "fixtures" / "stub-gh.py"


def marked(finding, review=KEY):
    return "Text.\n\n<!-- pr-review:1 review=%s finding=%s -->" % (review, finding)


class TestPendingComments(HostCase):
    """pending_comments reads the viewer's pending comments through the stand-in gh and joins them to findings by marker."""

    def setUp(self):
        super().setUp()
        self.state = self.home.parent / "state"
        bin_dir = self.home.parent / "bin"
        self.state.mkdir()
        bin_dir.mkdir()
        wrapper = bin_dir / "gh"
        wrapper.write_text('#!/bin/sh\nexec %s %s "$@"\n' % (sys.executable, STUB))
        wrapper.chmod(0o755)
        self.env.update(PATH=str(bin_dir) + os.pathsep + os.environ["PATH"], STUB_GH_DIR=str(self.state))
        self.put("viewer", "reviewer")
        self.put("reviews", json.dumps({"id": 4242, "node_id": "PRR_mine", "state": "PENDING", "submitted_at": None, "html_url": "", "user": "reviewer"}) + "\n")
        rows = [{"id": 4991340514, "node_id": "PRRC_a", "path": "a.ts", "line": 30, "body": marked("f1")},
                {"id": 4991340515, "node_id": "PRRC_b", "path": "a.ts", "line": 4, "body": marked("f2", "other/repo#1@abc")},
                {"id": 4991340516, "node_id": "PRRC_c", "path": "a.ts", "line": 9, "body": "By hand, no marker."},
                {"id": 4991340517, "node_id": "PRRC_d", "path": "a.ts", "line": 2, "body": marked("f3")}]
        self.put("reviewcomments", "".join(json.dumps(r) + "\n" for r in rows))

    def put(self, name, text):
        (self.state / name).write_text(text)

    def gh_calls(self):
        try:
            return [json.loads(l)["args"] for l in (self.state / "calls.jsonl").read_text().splitlines() if l.strip()]
        except OSError:
            return []

    def test_get_review_names_the_key_the_markers_hold(self):
        self.assertEqual(self.ask("get_review", review_id=REVIEW)["review"]["key"], KEY)

    def test_each_marked_comment_of_this_review_comes_back_with_both_ids(self):
        reply = self.ask("pending_comments", review_id=REVIEW, **WHO)
        self.assertTrue(reply["ok"])
        self.assertEqual(reply["key"], KEY)
        self.assertEqual(reply["comments"], [{"finding": "f1", "comment_id": 4991340514, "comment_node_id": "PRRC_a", "path": "a.ts", "line": 30, "body": "Text."},
                                             {"finding": "f3", "comment_id": 4991340517, "comment_node_id": "PRRC_d", "path": "a.ts", "line": 2, "body": "Text."}])
        self.assertNotIn("unavailable", reply)

    def test_a_comment_of_another_review_is_named_with_that_reviews_key(self):
        reply = self.ask("pending_comments", review_id=REVIEW, **WHO)
        self.assertEqual(reply["others"], [{"finding": "f2", "comment_id": 4991340515, "comment_node_id": "PRRC_b", "review": "other/repo#1@abc",
                                            "path": "a.ts", "line": 4, "body": "Text."}])
        rows = [{"id": 1, "node_id": "PRRC_a", "path": "a.ts", "line": 30, "body": marked("f1")}]
        self.put("reviewcomments", "".join(json.dumps(r) + "\n" for r in rows))
        self.assertNotIn("others", self.ask("pending_comments", review_id=REVIEW, **WHO))

    def test_listing_reviews_never_calls_gh(self):
        self.ask("list_reviews", **WHO)
        self.ask("get_review", review_id=REVIEW)
        self.assertEqual(self.gh_calls(), [])

    def test_a_second_request_inside_20_seconds_reuses_the_answer(self):
        replies, _ = self.talk(dict(op="pending_comments", review_id=REVIEW, **WHO), dict(op="pending_comments", review_id=REVIEW, **WHO))
        self.assertEqual(replies[0]["comments"], replies[1]["comments"])
        self.assertEqual(len([c for c in self.gh_calls() if "/reviews" in " ".join(c) and "/comments" not in " ".join(c)]), 1)

    def test_total_counts_every_pending_comment_marked_or_not(self):
        self.assertEqual(self.ask("pending_comments", review_id=REVIEW, **WHO)["total"], 4)

    def test_only_fresh_true_skips_the_cache(self):
        first = dict(op="pending_comments", review_id=REVIEW, **WHO)
        self.talk(first, dict(first, fresh="true"), dict(first, fresh=1))
        listed = lambda: len([c for c in self.gh_calls() if "/reviews/4242/comments" in " ".join(c)])
        self.assertEqual(listed(), 1)
        (self.state / "calls.jsonl").unlink()
        self.talk(first, dict(first, fresh=True), first)
        self.assertEqual(listed(), 2)

    def test_bodies_that_would_pass_the_limit_are_left_out_of_the_later_rows(self):
        rows = [{"id": n, "node_id": "PRRC_%d" % n, "path": "a.ts", "line": n, "body": "x" * 250_000 + marked("f%d" % n)} for n in (1, 2, 3, 4)]
        self.put("reviewcomments", "".join(json.dumps(r) + "\n" for r in rows))
        reply = self.ask("pending_comments", review_id=REVIEW, **WHO)
        self.assertEqual(reply["total"], 4)
        self.assertEqual(["body" in row for row in reply["comments"]], [True, True, False, False])
        self.assertNotIn("<!--", reply["comments"][0]["body"])

    def test_no_pending_review_is_an_empty_list(self):
        self.put("reviews", "")
        reply = self.ask("pending_comments", review_id=REVIEW, **WHO)
        self.assertEqual((reply["ok"], reply["comments"], reply["total"]), (True, [], 0))

    def test_someone_elses_pending_comments_are_not_returned(self):
        self.put("viewer", "someone-else")
        self.assertEqual(self.ask("pending_comments", review_id=REVIEW, **WHO)["comments"], [])

    def test_a_missing_gh_is_not_an_error(self):
        env = dict(self.env, PATH=str(Path(sys.executable).parent))
        replies, _ = self.talk(dict(op="pending_comments", review_id=REVIEW, **WHO), env=env)
        self.assertEqual((replies[0]["ok"], replies[0]["comments"]), (True, []))
        self.assertIn("unavailable", replies[0])
        self.assertNotIn("total", replies[0])

    def test_bad_requests(self):
        self.assertEqual(self.ask("pending_comments", review_id=REVIEW, owner="a/b", repo="c", pr="1")["state"], "bad-message")
        self.assertEqual(self.ask("pending_comments", review_id=REVIEW, owner="a", repo="c", pr="x")["state"], "bad-message")
        self.assertEqual(self.ask("pending_comments", review_id="nope", **WHO)["state"], "review-missing")
        self.assertEqual(self.gh_calls(), [])


OLDER_KEY = "vitejs/vite#18185@000000000000"


class TestReviewByKey(HostCase):
    """get_review reads the review a marker names: the one of this pull request whose key the marker holds."""

    def test_the_older_review_comes_back_by_its_key_in_the_same_shape(self):
        by_key = self.ask("get_review", review_key=OLDER_KEY, **WHO)
        by_id = self.ask("get_review", review_id=OLDER)
        self.assertEqual(by_key, by_id)
        self.assertEqual((by_key["review"]["id"], by_key["review"]["key"], by_key["review"]["head_sha"]), (OLDER, OLDER_KEY, "0" * 40))
        self.assertEqual([f["id"] for f in by_key["findings"]], ["f1", "f2"])
        self.assertEqual(set(by_key["findings"][0]), FINDING_KEYS)

    def test_a_key_no_review_of_this_pull_request_holds_is_missing(self):
        self.assertEqual(self.ask("get_review", review_key="vitejs/vite#18185@ffffffffffff", **WHO)["state"], "review-missing")
        self.assertEqual(self.ask("get_review", review_key=OLDER_KEY, owner="vitejs", repo="vite", pr="1")["state"], "review-missing")
        self.assertEqual(self.ask("get_review", review_key=OLDER_KEY)["state"], "review-missing")

    def test_a_key_that_is_not_text_is_a_bad_message_and_an_id_wins_over_a_key(self):
        for key in (5, "", "k" * 201, ["x"]):
            self.assertEqual(self.ask("get_review", review_key=key, **WHO)["state"], "bad-message", key)
        self.assertEqual(self.ask("get_review", review_id=REVIEW, review_key=OLDER_KEY, **WHO)["review"]["id"], REVIEW)

    def test_of_two_reviews_with_one_key_the_newest_is_read(self):
        ext_fixtures.put_run(self.home, FIXTURE / OLDER, name="vite-18185-again", created="2026-12-21T10:00:00Z")
        self.assertEqual(self.ask("get_review", review_key=OLDER_KEY, **WHO)["review"]["id"], "vite-18185-again")


class TestErrors(HostCase):
    def test_a_review_that_is_missing(self):
        for review_id in ("nope", "../x", "..", "a/b", "", None, 5):
            reply = self.ask("get_review", review_id=review_id)
            self.assertEqual((reply["ok"], reply["state"]), (False, "review-missing"), review_id)

    def test_a_review_that_is_not_json_or_is_a_link(self):
        self.file().write_text("{nope")
        self.assertEqual(self.ask("get_review", review_id=REVIEW)["state"], "review-unreadable")
        os.symlink(self.file(OLDER), self.runs / "link.json")
        self.assertEqual(self.ask("get_review", review_id="link")["state"], "review-missing")

    def test_bad_requests(self):
        self.assertEqual(self.ask("get_review", review_id=REVIEW, offset=-1)["state"], "bad-message")
        self.assertEqual(self.ask("get_review", review_id=REVIEW, offset="x")["state"], "bad-message")
        self.assertEqual(self.ask("rm_rf")["state"], "bad-op")
        self.assertEqual(self.talk(raw=frame(b"not json"))[0][0]["state"], "bad-message")
        self.assertEqual(self.talk(raw=frame({"v": 3, "op": "hello"}))[0][0]["state"], "protocol")

    def test_a_bug_inside_the_helper_becomes_one_reply_and_it_stays_up(self):
        env = dict(self.env, REVIEW_EXT_PAGE_BYTES="x")       # int("x") raises inside the request
        replies, code = self.talk(dict(op="get_review", review_id=REVIEW), dict(op="hello"), env=env)
        self.assertEqual(code, 0)
        self.assertEqual((replies[0]["ok"], replies[0]["state"]), (False, "host-error"))
        self.assertIn("ValueError", replies[0]["detail"])
        self.assertTrue(replies[1]["ok"])

    def test_a_cut_off_message_ends_the_helper_quietly(self):
        for raw in (b"", b"\x05\x00", struct.pack("<I", 50) + b"{}"):
            self.assertEqual(self.talk(raw=raw), ([], 0), raw)

    def test_a_message_that_claims_to_be_over_1_mb_gets_one_reply_and_is_not_read(self):
        replies, code = self.talk(raw=struct.pack("<I", 4_000_000_000))
        self.assertEqual(([r["state"] for r in replies], code), (["bad-message"], 0))


if __name__ == "__main__":
    unittest.main()
