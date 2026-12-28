"""INTERFACE.md, schema.json, the checker and the example provider agree. Run with: python3 -m unittest discover tests/interface"""
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent.parent
INTERFACE = ROOT / "interface"
EXAMPLE = ROOT / "providers" / "example"
FAKE = Path(__file__).resolve().parent / "fake_provider.py"
sys.path.insert(0, str(INTERFACE))
import check_provider as p  # noqa: E402
import rules  # noqa: E402

TEXT = (INTERFACE / "INTERFACE.md").read_text(encoding="utf-8")
BLOCKS = re.findall(r"<!-- example: ([^>]+?) -->\n```json\n(.*?)\n```", TEXT, re.S)
URL = {"pr": {"url": "https://github.com/acme/app/pull/12"}}


def quiet(*_):
    pass


class Document(unittest.TestCase):
    def shown(self, name):
        return [json.loads(block) for label, block in BLOCKS if label == name]

    def test_the_code_is_the_example_provider(self):
        self.assertEqual(TEXT.split("````python\n")[1].split("````")[0], (EXAMPLE / "provider.py").read_text(encoding="utf-8"))

    def test_the_example_answers_a_request_it_cannot_read(self):
        for raw in (b"", b"\x05\x00\x00\x00{nope", b"\x02\x00\x00\x00[]"):
            out = subprocess.run([sys.executable, str(EXAMPLE / "provider.py")], input=raw, capture_output=True, timeout=30).stdout
            self.assertEqual("failed", json.loads(out[4:])["error"]["code"], raw)

    def test_every_json_block_is_a_marked_example(self):
        self.assertEqual(TEXT.count("```json"), len(BLOCKS))
        self.assertEqual(len(BLOCKS), 13)

    def test_the_envelopes(self):
        for request in self.shown("request"):
            self.assertEqual(rules.shape("request", request, "request"), [])
        for answer in self.shown("answer"):
            self.assertEqual(rules.shape("success" if answer["ok"] else "failure", answer, "answer"), [])

    def test_the_review_exchange(self):
        lines = [block for label, block in BLOCKS if label == "exchange review"][0].split("\n")
        request, answer = map(json.loads, lines)
        self.assertEqual(rules.shape("request", request, "request") + rules.shape("review_input", request["input"], "input"), [])
        self.assertEqual(rules.shape("success", answer, "answer"), [])
        self.assertEqual(rules.output_problems("review", answer["output"], request["input"]), [])

    def test_the_outputs(self):
        given = self.shown("input improve")[0]
        self.assertEqual(rules.shape("comments_input", given, "input"), [])
        for job in ("hello", "reviews", "improve", "ask", "reply", "check", "walkthrough"):
            output = self.shown("output " + job)[0]
            asked = given if job in rules.COMMENT_JOBS else URL
            self.assertEqual(rules.output_problems(job, output, asked), [], job)

    def test_the_stop_example(self):
        given, output = re.search(r"Input `(\{.*?\})`, output `(\{.*?\})`", TEXT).groups()
        self.assertEqual(rules.shape("stop_input", json.loads(given), "input"), [])
        self.assertEqual(rules.output_problems("stop", json.loads(output), json.loads(given)), [])

    def test_the_registration_files(self):
        shown = self.shown("registration")[0]
        own = json.loads((EXAMPLE / "com.better_code_review.example.json").read_text(encoding="utf-8"))
        for one in (shown, own):
            self.assertEqual(rules.shape("registration", one, "file"), [])
        self.assertEqual(own["name"], "com.better_code_review.example")

    def test_the_input_files_are_right(self):
        for name in (INTERFACE / "examples").glob("*.input.json"):
            p.read_input(name.name.split(".")[0], str(name))

    def test_the_document_names_every_job_field_and_limit(self):
        def names(schema):
            for name, one in schema.get("properties", {}).items():
                yield name
                yield from names(one)
            if "items" in schema:
                yield from names(schema["items"])
        for name in {n for key, one in rules.DEFS.items() if key != "registration" for n in names(one)}:
            self.assertTrue('`%s`' % name in TEXT or '"%s"' % name in TEXT, name)
        for job in rules.JOBS:
            self.assertIn("`%s`" % job, TEXT)
        self.assertIn("{:,}".format(rules.MAX_BYTES), TEXT)

    def test_links_lead_somewhere(self):
        def anchors(text):
            return {re.sub(r"[^a-z0-9 _-]", "", h.lower()).replace(" ", "-") for h in re.findall(r"^#+ (.*)$", text, re.M)}
        for page in (INTERFACE / "INTERFACE.md", EXAMPLE / "README.md"):
            for link in re.findall(r"\]\(([^)\s]+)\)", re.sub(r"```.*?```", "", page.read_text(encoding="utf-8"), flags=re.S)):
                if link.startswith("https:"):
                    continue
                name, _, anchor = link.partition("#")
                target = page.parent / name if name else page
                self.assertTrue(target.exists(), link)
                if anchor:
                    self.assertIn(anchor, anchors(target.read_text(encoding="utf-8")), link)

    def test_the_readme_is_short(self):
        self.assertLess(len((EXAMPLE / "README.md").read_text(encoding="utf-8").splitlines()), 40)


class Tidy(unittest.TestCase):
    def test_the_example_keeps_the_spaces_inside_code(self):
        source = (ROOT / "providers" / "example" / "provider.py").read_text(encoding="utf-8")
        scope = {}
        exec(source[:source.index("\ntry:\n")], scope)
        text = "Use  this:\n```\nif x:\n    y  =  1\n```\nand `a  b`   too.\n    c  =  2"
        [result] = scope["improve"]({"comments": [{"key": "k", "thread": [{"body": text}]}]})["results"]
        self.assertEqual("Use this:\n```\nif x:\n    y  =  1\n```\nand `a  b` too.\n    c  =  2", result["text"])


class Checker(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        patch = mock.patch.multiple(p, POLL=0, GRACE=0.2)
        patch.start()
        self.addCleanup(patch.stop)

    def provider(self, fault):
        path = self.folder / (fault + ".py")
        path.write_text("#!%s\n%s" % (sys.executable, FAKE.read_text(encoding="utf-8")), encoding="utf-8")
        path.chmod(0o755)
        return str(path)

    def check(self, fault, **more):
        lines = []
        wrong = p.check(self.provider(fault), say=lines.append, **more)
        return wrong, "\n".join(lines)

    def fails(self, fault, *words):
        wrong, said = self.check(fault)
        for word in words:
            self.assertTrue(any(word in line for line in wrong), (fault, word, wrong))

    def test_good_providers_pass(self):
        self.assertEqual(p.check(str(EXAMPLE / "provider.py"), say=quiet), [])
        for fault in ("good", "no_stop", "refuses", "comment_error"):
            wrong, said = self.check(fault)
            self.assertEqual(wrong, [], fault)
        self.assertIn('could not do the comment', said)

    def test_the_input_file_form(self):
        given = p.read_input("improve", str(INTERFACE / "examples" / "improve.input.json"))
        self.assertEqual(self.check("good", job="improve", given=given)[0], [])
        run = subprocess.run([sys.executable, str(INTERFACE / "check_provider.py"), self.provider("good"), "improve",
                              str(INTERFACE / "examples" / "improve.input.json")], capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
        self.assertIn("your account pays", run.stdout)

    def test_batches(self):
        self.fails("missing_key", 'There is no result for the key "b"')
        self.fails("repeated_key", 'The key "b" has 2 results')
        self.fails("unknown_key", 'key is "z", which was not asked for')
        self.fails("empty_comment_error", "error is empty")

    def test_output_and_size(self):
        self.fails("too_big", "Keep the whole answer under 900000 bytes")
        self.fails("prints_first", "printed text on standard output before the answer")
        self.fails("prints_after", "extra bytes on standard output after the answer")
        self.fails("no_message", "answer.error.message is missing")

    def test_invisible_characters(self):
        self.fails("tag_characters", "holds invisible characters (U+E0041)")
        self.fails("zero_width", "holds invisible characters (U+200B)")
        for code in (0xE0000, 0xE007F):
            self.assertTrue(list(rules.invisible("a" + chr(code), "text")), hex(code))
        flag = "\U0001F3F4\U000E0067\U000E0062\U000E0073\U000E0063\U000E0074\U000E007F"
        self.assertEqual(list(rules.invisible("Flag " + flag, "text")), [])

    def test_the_rules_of_each_job(self):
        self.fails("no_proof", "has no proof with a quote")
        self.fails("drops_code", "changes or drops code", 'drops the opening "Nitpick"')
        self.fails("adds_link", "Write no links")
        self.fails("bad_quote", "after.quote is not in the diff")

    def test_time_limits(self):
        self.assertEqual([p.limit(j, {}) for j in ("hello", "reviews", "review", "stop", "ask", "walkthrough")],
                         [10, 10, 30, 30, 180, 600])
        self.assertEqual(p.limit("ask", {"comments": [1, 2]}), 600)
        with mock.patch.object(p, "limit", lambda job, given: 1):
            self.fails("hangs", "improve: The provider did not finish within 1 seconds")
            self.fails("child_holds_output", "still holds its standard output")
            self.fails("reads_to_the_end", "hello: The provider did not finish")

    def test_reviews_progress_and_stop(self):
        self.fails("done_at_once", "as running first, not done")
        self.fails("forgets", "does not return the review")
        self.fails("two_reviews", "A second press started another review")
        self.fails("bad_progress", "progress.text is missing", "progress.done must be a whole number")
        self.fails("stop_ignored", "still says running after stop")

    def test_a_program_that_cannot_start(self):
        wrong = p.check(str(self.folder / "nothing"), say=quiet)
        self.assertIn("could not be started", wrong[0])


class Fixes(unittest.TestCase):
    def test_a_program_that_never_reads_does_not_hang_the_checker(self):
        with tempfile.TemporaryDirectory() as folder:
            program = Path(folder) / "deaf"
            program.write_text("#!/bin/sh\nexec sleep 30\n")
            program.chmod(0o755)
            with self.assertRaises(p.Wrong):
                p.run(str(program), b"x" * 4_000_000, 1)

    def test_a_convention_source_is_a_name_not_a_path(self):
        source = rules.SCHEMA["definitions"]["finding"]["properties"]["convention"]["properties"]["source"]["pattern"]
        self.assertTrue(re.search(source, "AGENTS.md"))
        for path in ("/home/sam/AGENTS.md", "~/AGENTS.md", "C:\\AGENTS.md", "file:///a"):
            self.assertIsNone(re.search(source, path), path)

    def test_a_file_name_may_hold_a_joiner(self):
        self.assertEqual(list(rules.invisible({"path": "a\u200bb"}, "f")), [])
        self.assertTrue(list(rules.invisible({"body": "a\u200bb"}, "f")))



if __name__ == "__main__":
    unittest.main()
