"""The helper's hardening: every request is allow-listed by caller, bad input is refused calmly, nothing escapes the reviews folder or a checkout.

Everything runs in a temporary reviews folder and a temporary HOME. subprocess.Popen is replaced, so no test starts gh, git, claude or an
editor; what a request tried to start is noted, and only reads by gh and git are allowed.
"""
import importlib
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
PLUGIN = HERE.parent.parent
SCRIPTS = PLUGIN / "helper"
FIXTURE = HERE.parent / "fixtures" / "extension" / "runs"
REVIEW = "vite-18185-review"
HOST = SCRIPTS / "host.py"
sys.path.insert(0, str(SCRIPTS))

import host as ext_host  # noqa: E402
import ops  # noqa: E402
import ext_fixtures  # noqa: E402

NO_CALLER_NEEDED = {"hello"}          # reads nothing private: the protocol, the extension's version and which tools exist
BAD_CALLERS = [None, "", "evil", "GITHUB", "Extension", 5, True, ["github"], {"x": 1}]
REVIEW_OPS = ("get_review", "get_part", "note", "prompt_text", "open_editor", "pending_comments", "review_status")
TRAVERSAL = ["../x", "..", ".", "a/b", "/etc/passwd", "..%2f", "%2e%2e", "a\0b", "", " ", "x" * 5000, 5, None, ["a"], {"a": 1}, REVIEW + "/../" + REVIEW,
             REVIEW + ".notes", REVIEW + "\n", "-rf", "~"]


def op_modules():
    out = {}
    for info in __import__("pkgutil").iter_modules(ops.__path__):
        module = importlib.import_module("ops." + info.name)
        for name in getattr(module, "OPS", None) or {}:
            out[name] = module
    return out


class Sandbox(unittest.TestCase):
    def setUp(self):
        self.started = []
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.runs = root / "runs"
        shutil.copytree(FIXTURE, self.runs)
        (root / "home").mkdir()
        self.patches = [mock.patch.dict(os.environ, {"REVIEW_RUNS_DIR": str(self.runs), "HOME": str(root / "home"), "XDG_DATA_HOME": str(root / "data"),
                                                      "XDG_CONFIG_HOME": str(root / "config")}),
                        mock.patch.object(subprocess, "Popen", side_effect=self.record)]
        for p in self.patches:
            p.start()
        self.addCleanup(lambda: [p.stop() for p in self.patches])
        self.addCleanup(self.tmp.cleanup)

    popen = subprocess.Popen

    def record(self, argv, *args, **kwargs):
        """Nothing starts: every attempt is noted, and fails as a missing program would."""
        self.started.append([str(a) for a in argv])
        raise FileNotFoundError(argv[0])

    def only_reads(self):
        """What a request may start: gh and git reading. Never claude, an editor, or a gh call that writes."""
        for argv in self.started:
            self.assertIn(os.path.basename(argv[0]), ("gh", "git"), argv)
            self.assertFalse({"-X", "--method", "POST", "DELETE", "PATCH", "--input", "-f", "-F", "--field", "--raw-field"} & set(argv), argv)

    def ask(self, op, caller="extension", **fields):
        return ext_host.answer(dict(fields, v=2, op=op, caller=caller))


class TestEveryRequestIsAllowListed(Sandbox):
    def test_every_request_but_hello_has_a_callers_entry(self):
        for name, module in op_modules().items():
            if name in NO_CALLER_NEEDED:
                continue
            table = getattr(module, "CALLERS", None)
            self.assertIsInstance(table, dict, "%s has no CALLERS table" % module.__name__)
            self.assertIn(name, table, "%s has no CALLERS entry for %s" % (module.__name__, name))
            self.assertTrue(table[name] and set(table[name]) <= {"github", "extension"}, "%s: %r" % (name, table[name]))

    def test_every_request_refuses_an_unknown_caller_before_it_reads_anything(self):
        for name in ext_host.OPS:
            if name in NO_CALLER_NEEDED:
                continue
            for caller in BAD_CALLERS:
                reply = ext_host.answer({"v": 2, "op": name, "caller": caller})
                self.assertEqual((reply["ok"], reply.get("state")), (False, "not-allowed"), "%s with caller %r: %r" % (name, caller, reply))
            reply = ext_host.answer({"v": 2, "op": name})
            self.assertEqual(reply.get("state"), "not-allowed", "%s with no caller" % name)

    def test_only_the_extensions_own_pages_may_reach_the_archive(self):
        for name in ("archive", "all_reviews", "pr_state"):
            self.assertEqual(self.ask(name, caller="github")["state"], "not-allowed", name)

    def test_a_page_cannot_name_its_own_caller_through_the_service_worker(self):
        sw = (PLUGIN / "extension" / "sw.js").read_text()
        self.assertNotIn("msg.caller", sw)
        self.assertNotIn("fields.caller", sw)
        # fields are copied first and caller is set last, so a page's own `caller` field loses
        self.assertRegex(sw, r"Object\.assign\(\{ v: C\.version, op \}, fields \|\| \{\}, \{ caller: caller")


class TestBadInputIsRefusedCalmly(Sandbox):
    def test_garbage_fields_never_crash_a_request_or_start_a_process(self):
        garbage = [{}, {"review_id": 5}, {"owner": ["a"], "repo": {"b": 1}, "pr": None}, {"finding_id": "x" * 100000, "review_id": REVIEW},
                   {"finding_ids": "all", "review_id": REVIEW}, {"offset": -1, "review_id": REVIEW}, {"offset": "1", "review_id": REVIEW},
                   {"offset": 10 ** 30, "review_id": REVIEW}, {"part": "../../x", "review_id": REVIEW}, {"path": 5, "line": "x", "review_id": REVIEW},
                   {"changes": "x"}, {"changes": {"editor": ["x"]}}, {"reset": "all"}, {"kind": ["x"], "review_id": REVIEW}, {"pr": "9" * 5000, "owner": "a", "repo": "b"}]
        for name in ext_host.OPS:
            for caller in ("extension", "github"):
                for fields in garbage:
                    reply = self.ask(name, caller=caller, **fields)
                    self.assertNotEqual(reply.get("state"), "host-error", "%s %s %r gave %r" % (name, caller, list(fields), reply))
                    self.assertLess(len(json.dumps(reply)), ext_host.MAX_REPLY)
        self.only_reads()

    def test_review_ids_cannot_leave_the_reviews_folder(self):
        outside = self.runs.parent / "outside"
        outside.mkdir()
        (outside / "report.json").write_text(json.dumps({"meta": {"owner": "a", "repo": "b", "pr": "1", "head_sha": "f" * 40}, "findings": [], "verdict": {}}))
        (self.runs / "evil-link").symlink_to(outside)
        (self.runs / "evil-file.json").symlink_to(outside / "report.json")
        for review_id in TRAVERSAL + ["evil-link", "evil-file"]:
            for name in REVIEW_OPS:
                reply = self.ask(name, review_id=review_id, finding_id="f1", finding_ids=["f1"], kind="fix", confirmed=True, path="a.ts", line=1, part="checks",
                                 owner="vitejs", repo="vite", pr="18185")
                if name == "review_status":         # the review is optional for these: a bad id is ignored, never opened
                    continue
                self.assertFalse(reply["ok"], "%s accepted review_id %r" % (name, review_id))
                self.assertNotEqual(reply["state"], "host-error", "%s %r: %r" % (name, review_id, reply))
        self.only_reads()

    def test_list_reviews_skips_a_link_and_a_name_that_is_not_a_plain_id(self):
        outside = self.runs.parent / "outside"
        outside.mkdir()
        (self.runs / "evil-link").symlink_to(outside)
        os.mkdir(self.runs / "bad name")
        ids = [r["id"] for r in self.ask("list_reviews", owner="vitejs", repo="vite", pr="18185")["reviews"]]
        self.assertNotIn("evil-link", ids)
        self.assertNotIn("bad name", ids)

    def put_review(self):
        home = Path(os.environ["HOME"])
        ext_fixtures.put_run(home, FIXTURE / REVIEW)
        return home

    def test_the_editor_opens_only_files_inside_the_checkout(self):
        checkout = self.put_review() / "Code" / "vite"
        (checkout / "src").mkdir(parents=True)
        (checkout / "src" / "a.ts").write_text("x")
        real = subprocess.run
        env = dict(os.environ, GIT_CONFIG_GLOBAL="/dev/null", GIT_CONFIG_SYSTEM="/dev/null")
        with mock.patch.object(subprocess, "Popen", self.popen):
            for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:vitejs/vite.git"]):
                real(["git", "-C", str(checkout)] + args, check=True, capture_output=True, env=env)
        secret = self.runs.parent / "secret.txt"
        secret.write_text("s")
        (checkout / "link.ts").symlink_to(secret)
        (checkout / "linkdir").symlink_to(self.runs.parent)
        for path in ("../secret.txt", str(secret), "link.ts", "linkdir/secret.txt", "src/../../secret.txt", "/etc/passwd", "~/x"):
            reply = self.ask("open_editor", review_id=REVIEW, path=path, line=3)
            self.assertFalse(reply["ok"], path)
            self.assertIn(reply["state"], ("outside-checkout", "no-file"), "%s: %r" % (path, reply))
        for bad in (0, -1, True, "3", 10 ** 12, 1.5):
            self.assertEqual(self.ask("open_editor", review_id=REVIEW, path="src/a.ts", line=bad)["state"], "bad-message", bad)
        self.assertEqual(self.started, [], "no editor was started")

    def test_a_note_has_a_size_limit_and_a_plain_finding_id(self):
        self.put_review()
        long = "x" * 4001
        self.assertEqual(self.ask("note", review_id=REVIEW, finding_id="f1", text=long)["state"], "bad-message")
        self.assertEqual(self.ask("note", review_id=REVIEW, finding_id="a b\n<x>", text="a")["state"], "bad-message")
        self.assertEqual(self.ask("note", review_id=REVIEW, finding_id="../../x", text="a")["state"], "finding-missing", "an id is only ever a lookup key")
        self.assertEqual(self.ask("note", review_id=REVIEW, finding_id="f1", text=["a"])["state"], "bad-message")
        self.assertEqual(os.listdir(self.runs / REVIEW).count("notes.json"), 0)


def frame(data):
    return struct.pack("<I", len(data)) + data


def talk(raw):
    done = subprocess.run([sys.executable, "-I", str(HOST)], input=raw, capture_output=True, timeout=30,
                          env=dict(os.environ, REVIEW_RUNS_DIR=tempfile.gettempdir() + "/prr-none"))
    out, i = [], 0
    while i < len(done.stdout):
        n = struct.unpack("<I", done.stdout[i:i + 4])[0]
        out.append(json.loads(done.stdout[i + 4:i + 4 + n]))
        i += 4 + n
    return out, done


class TestTheWire(unittest.TestCase):
    def hello(self):
        return frame(json.dumps({"v": 2, "op": "hello"}).encode())

    def test_bad_json_gets_one_calm_reply_and_the_helper_carries_on(self):
        for body in (b"{nope", b"\xff\xfe", b"", b"[", b"nul"):
            out, done = talk(frame(body) + self.hello())
            self.assertEqual([r.get("state") for r in out][:1], ["bad-message"], body)
            self.assertTrue(out[-1]["ok"], body)
            self.assertEqual(done.stderr, b"", body)

    def test_json_that_is_not_an_object_is_refused_and_the_helper_carries_on(self):
        for body in (b"null", b"[]", b"5", b'"bad"', b"true", b"{}", b'{"v":3,"op":"hello"}', b'{"v":2}', b'{"v":2,"op":["x"]}', b'{"v":2,"op":{"a":1}}'):
            out, done = talk(frame(body) + self.hello())
            self.assertEqual(len(out), 2, "%r gave %r" % (body, out))
            self.assertFalse(out[0]["ok"], body)
            self.assertTrue(out[1]["ok"], body)
            self.assertEqual(done.stderr, b"", body)

    def test_a_deeply_nested_message_is_refused_and_the_helper_carries_on(self):
        out, done = talk(frame(b"[" * 200000 + b"]" * 200000) + self.hello())
        self.assertEqual(len(out), 2)
        self.assertFalse(out[0]["ok"])
        self.assertTrue(out[1]["ok"])

    def test_a_message_over_the_limit_is_refused_without_reading_it(self):
        for size in (ext_host.MAX_REPLY + 1, 2 ** 31, 2 ** 32 - 1):
            out, done = talk(struct.pack("<I", size) + b"x" * 100)
            self.assertEqual([r.get("state") for r in out], ["bad-message"], size)
            self.assertEqual((done.returncode, done.stderr), (0, b""))

    def test_a_cut_short_message_ends_the_helper_quietly(self):
        out, done = talk(struct.pack("<I", 50) + b"{}")
        self.assertEqual((out, done.returncode, done.stderr), ([], 0, b""))
        out, done = talk(b"\x01\x00")
        self.assertEqual((out, done.returncode, done.stderr), ([], 0, b""))

    def test_a_reply_over_one_megabyte_becomes_one_calm_line(self):
        buf = io.BytesIO()
        ext_host.send(buf, {"v": 2, "ok": True, "big": "x" * (ext_host.MAX_REPLY + 5)})
        raw = buf.getvalue()
        self.assertLess(len(raw), 1000)
        self.assertEqual(json.loads(raw[4:])["state"], "host-error")

    def test_a_bug_in_a_request_is_one_line_not_a_dead_process(self):
        with mock.patch.dict(ext_host.OPS, {"boom": lambda msg: 1 / 0}):
            reply = ext_host.answer({"v": 2, "op": "boom"})
        self.assertEqual((reply["ok"], reply["state"]), (False, "host-error"))
        self.assertLessEqual(len(reply["detail"]), 200)


if __name__ == "__main__":
    unittest.main()
