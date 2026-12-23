"""The helper's get_part request (helper/ops/parts.py) over a review in the shared format.

The review is written into a temporary HOME. The shared format carries the verdict, summary, rule count, checks and files not
read, so the other sections come back empty. Nothing leaves the machine."""
import json
import os
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))

sys.path.insert(0, str(HERE))

import browser_spec  # noqa: E402
import ext_fixtures  # noqa: E402
import host as ext_host  # noqa: E402
from ops import HostError, parts  # noqa: E402

ID = "fixture-parts"
SHA1 = "1234567890abcdef1234567890abcdef12345678"
REVIEW = {"format": 1, "id": ID, "pr": "https://github.com/acme/widgets/pull/12", "head_sha": SHA1,
          "created_at": "2026-12-20T10:00:00Z", "state": "done", "verdict": "request_changes",
          "summary": "Still to fix: a misplaced request.",
          "findings": [{"id": "f1", "body": "Body one", "title": "One", "path": "src/a.ts", "line": 3},
                       {"id": "f2", "body": "Body two"}],
          "conventions": {"state": "used", "count": 12},
          "checks": [{"name": "eslint", "state": "ran"}, {"name": "visual-check", "state": "skipped", "note": "No browser"}],
          "files": {"total": 20, "not_read": [{"path": "bun.lock", "why": "Lockfile, generated"}]}}

def ask(part, **extra):
    msg = dict({"v": 2, "op": "get_part", "caller": "extension", "review_id": ID, "part": part}, **extra)
    return ext_host.answer(msg)


def whole_part(part, **extra):
    """Every page of a part joined: (the data of page one with every page's rows added, the replies)."""
    replies, offset, data = [], 0, None
    while offset is not None:
        got = ask(part, offset=offset, **extra)
        assert got["ok"], got
        replies.append(got)
        if data is None:
            data = dict(got["data"])
        elif got["rows_key"]:
            data[got["rows_key"]] = data[got["rows_key"]] + got["data"][got["rows_key"]]
        offset = got["next"]
    return data, replies


class Base(unittest.TestCase):
    def setUp(self):
        self.home = ext_fixtures.temp_home(self)
        os.environ.pop("REVIEW_EXT_PAGE_BYTES", None)
        self.root = ext_fixtures.reviews_folder(self.home)
        self.root.mkdir(parents=True)
        self.path = self.root / (ID + ".json")
        self.path.write_text(json.dumps(REVIEW))

    def edit(self, change):
        review = json.loads(self.path.read_text())
        change(review)
        self.path.write_text(json.dumps(review))


class TestSummary(Base):
    def test_verdict_text_and_counts(self):
        got = ask("summary")
        self.assertTrue(got["ok"], got)
        data = got["data"]
        self.assertEqual((data["decision"], data["total"], data["head_sha"]), ("Request changes", 2, SHA1))
        self.assertEqual(data["text"], REVIEW["summary"])
        self.assertEqual(data["severities"], {"Unrated": 2})
        self.assertEqual(got["review"]["id"], ID)
        self.assertIsNone(got["next"])

    def test_every_verdict_and_none(self):
        for given, shown in (("approve", "Approve"), ("comment", "Comment")):
            self.edit(lambda r: r.update(verdict=given))
            self.assertEqual(ask("summary")["data"]["decision"], shown)
        self.edit(lambda r: r.pop("verdict"))
        self.assertEqual(ask("summary")["data"]["decision"], "")

    def test_text_is_cut(self):
        self.edit(lambda r: r.update(summary="x" * 9000))
        self.assertLessEqual(len(ask("summary")["data"]["text"]), 4000)


class TestChecked(Base):
    def test_rules_files_and_what_was_not_checked(self):
        data = ask("checked")["data"]
        self.assertEqual((data["conventions"]["ran"], data["conventions"]["rules"]), (True, 12))
        self.assertEqual(data["files_not_read"], [{"path": "bun.lock", "reason": "Lockfile, generated"}])
        self.assertEqual((data["files_read"], data["files_total"]), (19, 20))
        self.assertEqual(data["checks_not_run"], [{"type": "visual-check", "reason": "No browser"}])
        self.assertEqual(data["rules"], [])

    def test_a_review_with_no_rules(self):
        self.edit(lambda r: r.pop("conventions"))
        self.assertIsNone(ask("checked")["data"]["conventions"])


class TestLimits(Base):
    def test_every_reply_fits_what_chrome_allows(self):
        self.edit(lambda r: r.update(files={"total": 3000, "not_read": [{"path": "d/%d" % i + "x" * 900, "why": "w" * 200} for i in range(3000)]}))
        for part in parts.PARTS:
            self.assertLess(len(json.dumps(ask(part))), ext_host.MAX_REPLY)

    def test_a_page_holds_what_fits_and_at_least_one_row(self):
        rows = [{"n": "x" * 100}] * 5
        self.assertEqual(parts.page_of(rows, 0, 250)[1], 2)
        self.assertEqual(parts.page_of(rows, 2, 1)[1], 3)

    def test_a_bad_offset(self):
        for offset in (-1, "0", True, 100000):
            self.assertEqual(ask("checked", offset=offset)["state"], "bad-message", offset)

    def test_an_unreadable_newer_too_big_or_linked_file(self):
        for content in ("{not json", json.dumps(dict(REVIEW, format=2)), " " * (5 * 1024 * 1024) + json.dumps(REVIEW)):
            self.path.write_text(content)
            self.assertEqual(ask("summary")["state"], "review-unreadable", content[:20])
        other = self.home / "other.json"
        other.write_text(json.dumps(REVIEW))
        self.path.unlink()
        self.path.symlink_to(other)
        self.assertEqual(ask("summary")["state"], "review-missing")


class TestRefusals(Base):
    def test_an_unknown_part(self):
        self.assertEqual(ask("nothing")["state"], "bad-message")
        self.assertEqual(ask("understand")["state"], "bad-message")
        self.assertEqual(ask("../x")["state"], "bad-message")
        self.assertEqual(ask(None)["state"], "bad-message")

    def test_only_the_extension_and_github_may_ask(self):
        for caller in (None, "", "page", 7):
            msg = {"v": 2, "op": "get_part", "review_id": ID, "part": "summary", "caller": caller}
            self.assertEqual(ext_host.answer(msg)["state"], "not-allowed")
        msg = {"v": 2, "op": "get_part", "review_id": ID, "part": "summary"}
        self.assertEqual(ext_host.answer(msg)["state"], "not-allowed")
        for caller in ("github", "extension"):
            self.assertTrue(ask("summary", caller=caller)["ok"])

    def test_a_missing_review_and_a_path_in_the_name(self):
        for name in ("nothing-here", "../etc/passwd", "", None):
            msg = {"v": 2, "op": "get_part", "caller": "extension", "review_id": name, "part": "summary"}
            self.assertEqual(ext_host.answer(msg)["state"], "review-missing")

    def test_the_helper_finds_the_request_by_itself(self):
        self.assertIn("get_part", ext_host.OPS)
        with self.assertRaises(HostError):
            parts.get_part({"caller": "extension", "part": "nope", "review_id": ID})

    def test_the_diff_never_leaves(self):
        self.edit(lambda r: r.update(diff="SECRET-DIFF-TEXT"))
        for part in parts.PARTS:
            self.assertNotIn("SECRET-DIFF-TEXT", json.dumps(ask(part)))


class TestUiSpec(unittest.TestCase):
    def test_spec(self):
        """Runs tests/browser/ui-parts.spec.js: the three modules drawn in a plain page. See browser_spec.py for when it skips."""
        spec = HERE.parent / "browser" / "ui-parts.spec.js"
        browser_spec.run(self, [spec], "the ui modules' browser spec", 300)


if __name__ == "__main__":
    unittest.main()
