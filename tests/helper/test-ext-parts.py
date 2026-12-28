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


class TestTab(Base):
    def test_checks_conventions_and_files_as_the_file_wrote_them(self):
        data, _ = whole_part("tab")
        self.assertEqual([(c["name"], c["state"], c["note"]) for c in data["checks"][:2]], [("eslint", "ran", ""), ("visual-check", "skipped", "No browser")])
        self.assertEqual(data["conventions"], {"state": "used", "note": "", "count": 12})
        self.assertEqual(data["files"], {"total": 20, "not_read_count": 1, "not_read": [{"path": "bun.lock", "why": "Lockfile, generated"}]})
        self.assertIsNone(data["ticket"])
        self.assertEqual(data["created_at"], "2026-12-20T10:00:00Z")

    def test_a_check_names_its_findings_and_the_rest_get_a_row_of_their_own(self):
        self.edit(lambda r: r["checks"][0].update(findings=["f1"]))
        checks = whole_part("tab")[0]["checks"]
        self.assertEqual(checks[0]["findings"], [{"id": "f1", "title": "One", "path": "src/a.ts", "line": 3}])
        self.assertEqual((checks[0]["found_count"], checks[0]["ids"]), (1, ["f1"]))
        self.assertEqual((checks[-1]["name"], checks[-1]["ids"]), ("Other comments", ["f2"]))

    def test_counts_are_taken_before_a_list_is_cut(self):
        self.edit(lambda r: r.update(findings=[{"id": "n%d" % i, "body": "b"} for i in range(90)],
                                     checks=[{"name": "Bugs", "state": "ran", "findings": ["n%d" % i for i in range(90)]}],
                                     files={"total": 500, "not_read": [{"path": "d/%d" % i} for i in range(200)]}))
        data = whole_part("tab")[0]
        check = data["checks"][0]
        self.assertEqual((check["found_count"], len(check["ids"]), len(check["findings"]), len(data["checks"])), (90, 90, parts.LISTS, 1))
        self.assertEqual((data["files"]["not_read_count"], len(data["files"]["not_read"])), (200, parts.LISTS))

    def test_a_ticket_that_was_read_gives_its_points(self):
        self.edit(lambda r: r.update(ticket={"state": "read", "points": [{"text": "Empties", "state": "missing", "note": "No"}]}))
        self.assertEqual(whole_part("tab")[0]["ticket"], {"state": "read", "title": "", "url": "", "points": [{"text": "Empties", "state": "missing", "note": "No"}]})

    def test_a_ticket_that_could_not_be_read_keeps_its_state_and_link(self):
        self.edit(lambda r: r.update(ticket={"state": "not_read", "title": "Total", "url": "https://tickets.example/7"}))
        self.assertEqual(whole_part("tab")[0]["ticket"], {"state": "not_read", "title": "Total", "url": "https://tickets.example/7", "points": []})


class TestConventions(Base):
    def test_each_listed_convention_with_its_findings_named(self):
        self.edit(lambda r: r["conventions"].update(list=[
            {"title": "Names say the unit", "state": "broken", "section": "Naming", "text": "One.\n\n- two", "findings": ["f1"]},
            {"title": "Imports are sorted", "state": "tool"}]))
        data, replies = whole_part("conventions")
        self.assertEqual(replies[0]["rows_key"], "conventions")
        self.assertEqual(data["conventions"], [
            {"title": "Names say the unit", "state": "broken", "section": "Naming", "text": "One.\n\n- two", "findings": [{"id": "f1", "title": "One"}]},
            {"title": "Imports are sorted", "state": "tool", "section": "", "text": "", "findings": []}])

    def test_where_a_convention_is_written_and_the_commit_reviewed_after(self):
        self.edit(lambda r: (r.update(since_sha=SHA1), r["conventions"].update(list=[
            {"title": "A", "state": "followed", "source": "AGENTS.md", "url": "https://github.com/acme/app/blob/abc1234/AGENTS.md"}])))
        [row] = whole_part("conventions")[0]["conventions"]
        self.assertEqual(("AGENTS.md", "https://github.com/acme/app/blob/abc1234/AGENTS.md"), (row["source"], row["url"]))
        self.assertEqual(SHA1, whole_part("tab")[0]["since_sha"])

    def test_no_list_gives_no_rows(self):
        self.assertEqual(whole_part("conventions")[0], {"conventions": []})

    def test_a_long_list_is_paged_and_every_row_arrives_once(self):
        self.edit(lambda r: r["conventions"].update(list=[{"title": "c%d" % i, "state": "followed", "text": "x" * 4000} for i in range(500)]))
        data, replies = whole_part("conventions")
        self.assertGreater(len(replies), 2)
        for reply in replies:
            self.assertLess(len(json.dumps(reply)), 600000)
        self.assertEqual([c["title"] for c in data["conventions"]], ["c%d" % i for i in range(500)])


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
            self.assertEqual(ask("tab", offset=offset)["state"], "bad-message", offset)

    def test_an_unreadable_newer_too_big_or_linked_file(self):
        for content in ("{not json", json.dumps(dict(REVIEW, format=2)), " " * (5 * 1024 * 1024) + json.dumps(REVIEW)):
            self.path.write_text(content)
            self.assertEqual(ask("tab")["state"], "review-unreadable", content[:20])
        other = self.home / "other.json"
        other.write_text(json.dumps(REVIEW))
        self.path.unlink()
        self.path.symlink_to(other)
        self.assertEqual(ask("tab")["state"], "review-missing")


class TestRefusals(Base):
    def test_an_unknown_part(self):
        self.assertEqual(ask("nothing")["state"], "bad-message")
        self.assertEqual(ask("understand")["state"], "bad-message")
        self.assertEqual(ask("../x")["state"], "bad-message")
        self.assertEqual(ask(None)["state"], "bad-message")

    def test_only_the_extension_and_github_may_ask(self):
        for caller in (None, "", "page", 7):
            msg = {"v": 2, "op": "get_part", "review_id": ID, "part": "tab", "caller": caller}
            self.assertEqual(ext_host.answer(msg)["state"], "not-allowed")
        msg = {"v": 2, "op": "get_part", "review_id": ID, "part": "tab"}
        self.assertEqual(ext_host.answer(msg)["state"], "not-allowed")
        for caller in ("github", "extension"):
            self.assertTrue(ask("tab", caller=caller)["ok"])

    def test_a_missing_review_and_a_path_in_the_name(self):
        for name in ("nothing-here", "../etc/passwd", "", None):
            msg = {"v": 2, "op": "get_part", "caller": "extension", "review_id": name, "part": "tab"}
            self.assertEqual(ext_host.answer(msg)["state"], "review-missing")

    def test_the_helper_finds_the_request_by_itself(self):
        self.assertIn("get_part", ext_host.OPS)
        with self.assertRaises(HostError):
            parts.get_part({"caller": "extension", "part": "nope", "review_id": ID})

    def test_the_diff_never_leaves(self):
        self.edit(lambda r: r.update(diff="SECRET-DIFF-TEXT"))
        for part in parts.PARTS:
            self.assertNotIn("SECRET-DIFF-TEXT", json.dumps(ask(part)))


if __name__ == "__main__":
    unittest.main()
