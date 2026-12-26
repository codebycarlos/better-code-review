#!/usr/bin/env python3
"""The browser specs' stand-in for the helper answers with the keys the real helper sends, so the two cannot drift apart."""
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
PLUGIN = HERE.parent.parent
sys.path.insert(0, str(PLUGIN / "helper"))
sys.path.insert(0, str(HERE))

import ext_fixtures  # noqa: E402
import host  # noqa: E402
from ops import status  # noqa: E402

STUB = HERE.parent / "fixtures" / "stub-gh.py"
STAND_IN = PLUGIN / "tests" / "browser" / "helper-stand-in.js"
HEAD = "a" * 40
FINDING = {"id": "f1", "path": "src/a.ts", "line": 3, "headline": "One", "body": "Body"}
REPORT = {"meta": {"owner": "acme", "repo": "widgets", "pr": 42, "head_sha": HEAD}, "findings": [FINDING]}
FIXTURE = {"head": HEAD, "findings": [], "coverage": [{"path": "src/a.ts", "read": False, "reason_not_read": "Too large"}]}
ASKS = [{"op": "review_status"}, {"op": "github_info"}, {"op": "list_reviews"}, {"op": "list_reviews", "board": True}, {"op": "get_review"},
        {"op": "get_part", "part": "tab"}, {"op": "pending_comments"}, {"op": "walkthrough_get"}, {"op": "walkthrough_cancel"}]
RUN = """
const s = require(process.argv[1]), asks = JSON.parse(process.argv[2]), out = [];
global.self = global; global.chrome = { runtime: {} };
s.install(JSON.parse(process.argv[3]));
for (const a of asks) chrome.runtime.sendNativeMessage('', a, (reply) => out.push(reply));
setTimeout(() => console.log(JSON.stringify({ replies: out, running: s.running(), last: s.last(), comments: s.comments(), review: s.review() })), 50);
"""


def extra(stand_in, real, where):
    """Every key path the stand-in sends that the real reply lacks."""
    if isinstance(stand_in, dict) and isinstance(real, dict):
        out = [where + "." + k for k in stand_in if k not in real]
        return out + [p for k in stand_in if k in real for p in extra(stand_in[k], real[k], where + "." + k)]
    if isinstance(stand_in, list) and isinstance(real, list) and stand_in and real:
        return extra(stand_in[0], real[0], where + "[]")
    return []


class TestTheStandInAnswersAsTheHelperDoes(unittest.TestCase):
    def setUp(self):
        home = ext_fixtures.temp_home(self)
        bin_dir, state = home.parent / "bin", home.parent / "gh"
        bin_dir.mkdir()
        state.mkdir()
        (bin_dir / "gh").write_text('#!/bin/sh\nexec %s %s "$@"\n' % (sys.executable, STUB))
        (bin_dir / "gh").chmod(0o755)
        os.environ.update(PATH=str(bin_dir) + os.pathsep + os.environ["PATH"], STUB_GH_DIR=str(state))
        self.review_id = ext_fixtures.put(home, REPORT, name="one")
        path = ext_fixtures.reviews_folder(home) / "one.json"
        saved = json.loads(path.read_text())
        saved["files"] = {"total": 1, "not_read": [{"path": "src/a.ts", "why": "Too large"}]}
        path.write_text(json.dumps(saved))
        done = subprocess.run(["node", "-e", RUN, str(STAND_IN), json.dumps(ASKS), json.dumps(FIXTURE)], capture_output=True, text=True, timeout=30)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.stand_in = json.loads(done.stdout)

    def real(self, ask):
        msg = dict({"v": 2, "caller": "extension" if ask.get("board") or ask["op"] == "get_review" else "github",
                    "owner": "acme", "repo": "widgets", "pr": 42, "head": HEAD, "review_id": self.review_id}, **ask)
        reply = host.answer(msg)
        if not reply["ok"]:
            reply = host.answer(dict(msg, caller="extension"))
        self.assertTrue(reply["ok"], (ask, reply))
        return reply

    def test_every_reply_has_the_real_keys(self):
        for ask, mine in zip(ASKS, self.stand_in["replies"]):
            real = self.real(ask)
            self.assertEqual(extra(mine, real, ask["op"]), [], ask)
            self.assertEqual(sorted(set(real) - set(mine) - {"others"}), [], "the stand-in leaves out a key of " + ask["op"])

    def test_the_parts_of_review_status_have_the_real_keys(self):
        real = {"running": status.running_reply("2026-12-20T10:00:00Z", {}, "one"), "last": status.ended("failed", "x"),
                "comments": status.comments_of({"findings": [{"comment": {"result": "added"}}]}),
                "review": self.real({"op": "review_status"})["review"]}
        for name, shape in real.items():
            self.assertEqual(sorted(self.stand_in[name]), sorted(shape), name)


if __name__ == "__main__":
    unittest.main()
