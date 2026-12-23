"""helper/ops/replies.py, helper/ops/since.py and helper/cli.py. GitHub is a fake `gh`; the clone is made here by git."""
import json
import os
import stat
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
HELPER = HERE.parent.parent / "helper"
sys.path.insert(0, str(HELPER))

from ops import HostError, replies, since, store  # noqa: E402

FAKE = r'''#!/usr/bin/env python3
import json, re, sys
STATE, CALLS = %r, %r
state = json.load(open(STATE))
args = sys.argv[1:]
open(CALLS, "a").write(json.dumps(args) + "\n")

def save():
    json.dump(state, open(STATE, "w"))

def fail(text):
    sys.stderr.write(text + "\n")
    sys.exit(1)

def lines(rows):
    print("\n".join(json.dumps(r) for r in rows))

if state.get("down"):
    fail("offline")
if args[:2] == ["api", "user"]:
    print("ada")
    sys.exit(0)
if "POST" in args:
    body = json.load(sys.stdin)["body"]
    root = int(args[3].split("/")[-2])
    mode = state.get("post", "")
    if mode == "500":
        fail("gh: Server Error (HTTP 500)")
    if mode == "422":
        fail("gh: Validation Failed (HTTP 422)")
    new = {"id": 900 + len(state["comments"]), "node_id": "PRRC_new", "in_reply_to_id": root, "body": body, "user": "ada",
           "review": 77, "url": "https://github.com/acme/widgets/pull/7#r900"}
    state["comments"].append(new)
    if mode == "pending":
        state["reviews"].append({"id": 77, "state": "PENDING", "user": "ada"})
    save()
    if mode == "lost":
        fail("gh: timeout")
    print(json.dumps(dict(new, html_url=new["url"])))
    sys.exit(0)
path = [a for a in args[1:] if a.startswith("repos/")][0]
if path.endswith("/pulls/7/comments"):
    lines(state["comments"])
elif path.endswith("/pulls/7/reviews"):
    lines(state["reviews"])
elif path.endswith("/pulls/7/commits"):
    lines(state.get("commits", []))
elif path.endswith("/pulls/7"):
    print(state.get("head", ""))
elif "/contents/" in path:
    fail("gh: Not Found (HTTP 404)")
elif "/commits/" in path:
    print(json.dumps({"files": state["files"][path.split("/")[-1]]}))
elif "/pulls/comments/" in path:
    found = [c for c in state["comments"] if str(c["id"]) == path.split("/")[-1]]
    if not found:
        fail("gh: Not Found (HTTP 404)")
    print(json.dumps({"node_id": found[0]["node_id"], "pull_request_url": "https://api.github.com/repos/acme/widgets/pulls/7"}))
elif "/issues/comments/" in path:
    if not path.endswith("/50"):
        fail("gh: Not Found (HTTP 404)")
    print(json.dumps({"node_id": "IC_1", "issue_url": "https://api.github.com/repos/acme/widgets/issues/7"}))
else:
    fail("unexpected " + path)
'''


def comment(n, body="Why is this here?", user="bo", parent=None, **more):
    return dict({"id": n, "node_id": "PRRC_%d" % n, "in_reply_to_id": parent, "body": body, "user": user, "review": 1}, **more)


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
        self.world(comments=[comment(10), comment(11, "Because of the cache.", "cy", 10)], reviews=[])

    def world(self, **state):
        self.state.write_text(json.dumps(state))

    def change(self, **more):
        self.world(**dict(json.loads(self.state.read_text()), **more))

    def posts(self):
        if not self.calls.exists():
            return []
        return [a for a in map(json.loads, self.calls.read_text().splitlines()) if "POST" in a]

    def msg(self, **fields):
        return dict({"v": 2, "caller": "github", "owner": "acme", "repo": "widgets", "pr": "7"}, **fields)


class Sending(Base):
    def send(self, **fields):
        base = {"comment_id": 11, "last_id": 11, "request_id": "request-0001", "text": "It is for the retry."}
        return replies.reply_send(self.msg(**dict(base, **fields)))

    def test_one_reply_on_the_first_comment_of_the_thread(self):
        replies.save_draft("acme/widgets", 7, "PRRC_10", "a draft")
        done = self.send()
        self.assertEqual((done["sent"], done["where"], done["thread"]), (True, "thread", 10))
        self.assertEqual(len(self.posts()), 1)
        self.assertIn("repos/acme/widgets/pulls/7/comments/10/replies", self.posts()[0])
        self.assertEqual(replies.reply_drafts(self.msg())["drafts"], {})

    def test_the_same_press_twice_and_at_once_sends_one(self):
        got = []
        pair = [threading.Thread(target=lambda: got.append(self.send())) for _ in range(2)]
        for one in pair:
            one.start()
        for one in pair:
            one.join()
        self.assertEqual([g["sent"] for g in got], [True, True])
        self.assertTrue(self.send()["reused"])
        self.assertEqual(len(self.posts()), 1)

    def test_a_second_request_id_with_the_same_words_adds_nothing(self):
        self.send()
        again = self.send(request_id="request-0002")
        self.assertTrue(again["reused"])
        self.assertEqual(len(self.posts()), 1)

    def test_an_id_used_for_other_words(self):
        self.send()
        self.assertEqual(self.send(text="Other words.")["reason"], "used-id")

    def test_refusals_send_nothing(self):
        self.assertEqual(self.send(comment_id=999)["reason"], "not-found")
        self.assertEqual(self.send(last_id=10)["reason"], "changed")
        self.assertEqual(self.send(last_body="what it said before an edit")["reason"], "changed")
        self.change(reviews=[{"id": 5, "state": "PENDING", "user": "ada"}])
        self.assertEqual(self.send()["reason"], "pending-review")
        self.change(down=True)
        self.assertEqual(self.send()["reason"], "github")
        self.assertEqual(self.posts(), [])

    def test_only_an_explicit_request_with_the_words(self):
        for bad in ({"caller": "bridge"}, {"text": "  "}, {"text": None}, {"comment_id": "11"}, {"request_id": "x"},
                    {"last_id": None}, {"owner": "a/b"}):
            with self.assertRaises(HostError):
                self.send(**bad)
        self.assertEqual(self.posts(), [])

    def test_a_lost_answer_is_looked_up(self):
        self.change(post="lost")
        self.assertTrue(self.send()["sent"])
        self.assertEqual(len(self.posts()), 1)

    def test_an_unknown_outcome_is_never_sent_again(self):
        self.change(post="500")
        self.assertEqual(self.send()["reason"], "unknown")
        self.change(post="")
        self.assertEqual(self.send()["reason"], "unknown")
        self.assertEqual(len(self.posts()), 1)

    def test_a_refused_reply_can_be_pressed_again(self):
        self.change(post="422")
        self.assertEqual(self.send()["reason"], "rejected")
        self.change(post="")
        self.assertTrue(self.send()["sent"])
        self.assertEqual(len(self.posts()), 2)

    def test_it_says_when_the_reply_went_into_a_pending_review(self):
        self.change(post="pending")
        done = self.send()
        self.assertEqual(done["where"], "pending")
        self.assertIn("pending review", done["message"])


class Command(Base):
    def run_command(self, words, *args):
        return subprocess.run([sys.executable, str(HELPER / "cli.py")] + list(args), input=words, capture_output=True, text=True, timeout=30)

    def test_it_saves_a_draft_and_posts_nothing(self):
        for number, node in (("10", "PRRC_10"), ("50", "IC_1")):
            done = self.run_command("My draft\nsecond line\n", "reply", "save", number)
            self.assertEqual(done.returncode, 0, done.stderr)
            self.assertIn("Nothing was posted", done.stdout)
            self.assertEqual(replies.reply_drafts(self.msg())["drafts"][node]["text"], "My draft\nsecond line")
        self.assertEqual(self.posts(), [])

    def test_what_it_refuses(self):
        for words, args in (("x", ["reply", "send", "10"]), ("", ["reply", "save", "10"]), ("x", ["reply", "save", "999"]),
                            ("x", ["reply", "save", "../1"]), ("x", ["reply", "save", "10", "--repo", "nope"])):
            self.assertNotEqual(self.run_command(words, *args).returncode, 0, args)
        self.assertEqual(replies.reply_drafts(self.msg())["drafts"], {})

    def test_the_draft_of_a_screen(self):
        replies.reply_draft_save(self.msg(node_id="PRRC_10", text="typed"))
        self.assertEqual(replies.reply_drafts(self.msg())["drafts"]["PRRC_10"]["text"], "typed")
        replies.reply_draft_save(self.msg(node_id="PRRC_10", text=""))
        self.assertEqual(replies.reply_drafts(self.msg())["drafts"], {})


class Since(Base):
    def git(self, *args):
        env = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1", GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.com",
                   GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@example.com")
        done = subprocess.run(["git", "-C", str(self.clone)] + list(args), capture_output=True, text=True, env=env, check=True, timeout=30)
        return done.stdout.strip()

    def commit(self, name, lines):
        (self.clone / name).write_text("".join(line + "\n" for line in lines))
        self.git("add", name)
        self.git("commit", "-qm", "edit " + name)
        return self.git("rev-parse", "HEAD")

    def setUp(self):
        super().setUp()
        self.clone = self.root / "Code" / "widgets"
        self.clone.mkdir(parents=True)
        self.git("init", "-q")
        self.git("remote", "add", "origin", "https://github.com/acme/widgets.git")
        body = ["line %d" % n for n in range(1, 31)]
        self.first = self.commit("a.py", body)
        self.other = self.commit("b.py", ["x"])
        self.top = self.commit("a.py", ["new top"] + body)
        self.fix = self.commit("a.py", ["new top"] + body[:9] + ["line ten, better"] + body[10:])
        self.shas = [self.first, self.other, self.top, self.fix]
        self.say(made=self.first)

    def say(self, made, line=10, reviews=(), **more):
        rows = [{"sha": s, "parents": [p], "message": "m", "author": "bo", "date": "2026-01-0%dT00:00:00Z" % (n + 2)}
                for n, (s, p) in enumerate(zip(self.shas, [self.first] + self.shas[:-1]))]
        rows[0]["parents"] = []
        on = {"path": "a.py", "line": line, "original_line": line, "side": "RIGHT", "subject_type": "line",
              "original_commit_id": made, "created_at": "2026-01-01T00:00:00Z"}
        self.world(comments=[comment(10, **on)], reviews=list(reviews), commits=rows, head=self.shas[-1], **more)

    def facts(self):
        return since.reply_facts(self.msg(comment_ids=[10]))["facts"]["10"]

    def test_the_line_is_followed_through_the_commits(self):
        got = self.facts()
        self.assertEqual([c["touches"] for c in got["commits"]], ["", "file", "line"])
        self.assertEqual((got["line"], got["changed"], got["code_from"]), (11, True, "clone"))
        self.assertIn("+line ten, better", got["commits"][-1]["diff"])
        self.assertIn("11| line ten, better", got["code"])
        self.assertEqual(self.posts(), [])

    def test_a_line_nobody_touched(self):
        self.say(made=self.first, line=25)
        got = self.facts()
        self.assertEqual((got["changed"], got["line"]), (False, 26))

    def test_without_the_clone_github_is_read(self):
        os.rename(self.clone, self.root / "elsewhere")
        patch = "@@ -10 +10 @@\n-line 10\n+line ten"
        files = {self.other: [], self.top: [], self.fix: [{"filename": "a.py", "status": "modified", "changes": 2, "patch": patch}]}
        self.say(made=self.first, files=files)
        got = self.facts()
        self.assertEqual([c["touches"] for c in got["commits"]], ["", "", "line"])
        self.assertEqual(got["code_from"], "none")

    def test_the_commit_of_the_last_review_and_a_force_push(self):
        mine = {"id": 3, "state": "COMMENTED", "user": "ada", "commit_id": self.other, "submitted_at": "2026-01-02", "body": "ok"}
        self.say(made=self.first, reviews=[mine])
        got = since.since_check(self.msg(comment_ids=[10, 4]))
        self.assertEqual((got["review"]["sha"], got["force_pushed"], got["new_commits"]), (self.other, False, 2))
        self.assertTrue(got["comments"]["10"]["changed"])
        self.assertIn("missing", got["comments"]["4"])
        self.say(made=self.first, reviews=[dict(mine, commit_id="f" * 40)])
        self.assertTrue(since.since_check(self.msg(comment_ids=[10]))["force_pushed"])

    def test_a_review_that_is_only_a_reply_does_not_count(self):
        mine = {"id": 8, "state": "COMMENTED", "user": "ada", "commit_id": self.fix, "submitted_at": "2026-01-09", "body": ""}
        self.say(made=self.first, reviews=[mine])
        state = json.loads(self.state.read_text())
        self.change(comments=state["comments"] + [comment(12, "ok", "ada", 10, review=8)])
        self.assertIsNone(since.since_check(self.msg(comment_ids=[10]))["review"])

    def test_a_rewritten_history(self):
        lost = self.commit("a.py", ["gone"])
        self.git("checkout", "-q", self.fix)
        self.say(made="e" * 40)
        self.assertEqual((self.facts()["history_changed"], self.facts()["changed"]), (True, None))
        self.say(made=lost, line=1)
        self.assertTrue(self.facts()["changed"])


if __name__ == "__main__":
    unittest.main()
