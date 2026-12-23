"""Run with: python3 -m unittest discover tests"""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "format"))
import check_review as c

EXAMPLES = ROOT / "format" / "examples"


def small(**changes):
    review = json.loads((EXAMPLES / "valid" / "1-smallest.json").read_text(encoding="utf-8"))
    review.update(changes)
    return json.dumps(review).encode("utf-8")


class Format(unittest.TestCase):
    def test_valid_examples_have_no_problem(self):
        names = sorted((EXAMPLES / "valid").glob("*.json"))
        self.assertEqual(len(names), 4)
        for name in names:
            self.assertEqual(c.problems(c.parse(name.read_bytes())), [], name.name)

    def test_invalid_examples_say_what_is_wrong(self):
        expected = json.loads((EXAMPLES / "invalid" / "expected.json").read_text(encoding="utf-8"))
        self.assertEqual(len(expected), 7)
        for name, words in expected.items():
            found = c.problems(c.parse((EXAMPLES / "invalid" / name).read_bytes()))
            lines = [c.place(at) + " " + message for at, kind, message in found]
            self.assertEqual(len(lines), 1, (name, lines))
            self.assertIn(words, lines[0])

    def test_the_document_shows_the_smallest_example(self):
        text = (ROOT / "docs" / "reviewer-contract.md").read_text(encoding="utf-8")
        shown = json.loads(text.split("```json\n")[1].split("```")[0])
        self.assertEqual(shown, json.loads((EXAMPLES / "valid" / "1-smallest.json").read_text(encoding="utf-8")))

    def test_the_document_names_every_field(self):
        text = (ROOT / "docs" / "reviewer-contract.md").read_text(encoding="utf-8")

        def names(schema):
            for name, one in schema.get("properties", {}).items():
                yield name
                yield from names(one)
            if "items" in schema:
                yield from names(schema["items"])
        for name in set(names(c.SCHEMA)):
            self.assertIn("`%s`" % name, text)

    def test_one_bad_finding_does_not_hide_the_others(self):
        good, bad = {"id": "a", "body": "One"}, {"id": "b"}
        review, left_out = c.read_review(small(findings=[good, bad, 7]))
        self.assertEqual(review["findings"], [good])
        self.assertEqual(len(left_out), 2)

    def test_a_bad_optional_part_is_left_out(self):
        review, left_out = c.read_review(small(ticket={"state": 3}, verdict="maybe", summary="Fine"))
        self.assertNotIn("ticket", review)
        self.assertNotIn("verdict", review)
        self.assertEqual(review["summary"], "Fine")
        self.assertEqual(len(review["findings"]), 1)

    def test_a_bad_ticket_point_leaves_out_only_the_ticket(self):
        for point in ({"text": "One"}, {"state": "met"}, {"text": "One", "state": "done"}, 7):
            review, left_out = c.read_review(small(ticket={"state": "read", "points": [point]}, summary="Fine"))
            self.assertNotIn("ticket", review, point)
            self.assertEqual((review["summary"], len(review["findings"]), len(left_out)), ("Fine", 1, 1), point)

    def test_an_unknown_ticket_field_keeps_the_ticket(self):
        ticket = {"state": "read", "points": [{"text": "One", "state": "met", "change": 1}], "changes": []}
        review, left_out = c.read_review(small(ticket=ticket))
        self.assertEqual((review["ticket"], left_out), (ticket, []))
        self.assertEqual([kind for at, kind, message in c.problems(review)], ["unknown", "unknown"])

    def test_long_text_is_cut(self):
        review, left_out = c.read_review(small(message="x" * 300))
        self.assertEqual((len(review["message"]), left_out), (200, []))

    def test_unreadable(self):
        for raw in (b"{", b"[]", b"\xff", small(format=2), small(format=True), small(state="complete"), small(findings=None), b"[" * 200000):
            with self.assertRaises(c.Unreadable):
                c.read_review(raw)
        with self.assertRaisesRegex(c.Unreadable, "newer"):
            c.read_review(small(format=2, state="other"))

    def test_unknown_fields_are_ignored(self):
        review, left_out = c.read_review(small(mood="good"))
        self.assertEqual(left_out, [])


if __name__ == "__main__":
    unittest.main()
