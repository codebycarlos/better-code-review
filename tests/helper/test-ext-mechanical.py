"""The helper's mechanical request (helper/ops/mechanical.py), against a real git repository made in a temporary folder.
Nothing leaves the machine: git is read-only and no model is called."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))

import host as ext_host  # noqa: E402
from ops import mechanical, start  # noqa: E402

FIXTURE = HERE.parent / "fixtures" / "extension" / "review-parts.json"
ID = "mech-review"
SKIP = "git is not installed" if shutil.which("git") is None else ""

FUNCS = {
    "alpha": "export function alphaFunction(input: number): number {\n  const doubled = input * 2;\n  const shifted = doubled + 100;\n  return shifted;\n}\n",
    "beta": "export function betaFunction(input: string): string {\n  const trimmed = input.trim();\n  const upper = trimmed.toUpperCase();\n  return upper;\n}\n",
    "gamma": "export function gammaFunction(items: number[]): number {\n  let total = 0;\n  for (const item of items) {\n    total += item;\n  }\n  return total;\n}\n",
}
RENAMED = "".join("export const value%d = 'a long enough line to be a block %d';\n" % (i, i) for i in range(12))
ROOMY = "export function layout() {\n  const rows = [1, 2, 3];\n  return rows.map((row) => row * 2);\n}\n"
SQUEEZED = "export function layout() { const rows = [1, 2, 3]; return rows.map((row) => row * 2); }\n"
REAL_BEFORE = "export const limit = 10;\nexport const name = 'widget';\n"
REAL_AFTER = "export const limit = 20;\nexport const name = 'widget';\nexport const extra = true;\n"


def git(root, *args):
    env = dict(os.environ, GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.com", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@example.com",
               GIT_CONFIG_GLOBAL="/dev/null", GIT_CONFIG_SYSTEM="/dev/null")
    done = subprocess.run(["git", "-C", str(root)] + list(args), capture_output=True, text=True, env=env)
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


def put(root, rel, text):
    path = Path(root) / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


class Base(unittest.TestCase):
    def setUp(self):
        if SKIP:
            self.skipTest(SKIP)
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(os.path.realpath(self.tmp.name))
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.reviews = self.root / "reviews"
        self.reviews.mkdir()
        old = os.environ.copy()
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
        self.home = self.root / "home"
        (self.home / "Code").mkdir(parents=True)
        os.environ.update(REVIEW_RUNS_DIR=str(self.reviews), PR_REVIEW_WORK_DIR=str(self.root / "state"), HOME=str(self.home))
        old_extra = start.EXTRA_PATH
        start.EXTRA_PATH = ()
        self.addCleanup(lambda: setattr(start, "EXTRA_PATH", old_extra))
        git(self.repo, "init", "-q", "-b", "main")
        git(self.repo, "config", "gc.auto", "0")
        put(self.repo, "src/order.ts", FUNCS["alpha"] + "\n" + FUNCS["beta"])
        put(self.repo, "src/from.ts", FUNCS["gamma"] + "\nexport const keep = 'keep this line in the file';\n")
        put(self.repo, "src/to.ts", "export const here = 'this file receives a function';\n")
        put(self.repo, "old/name.ts", RENAMED)
        put(self.repo, "src/layout.ts", ROOMY)
        put(self.repo, "src/real.ts", REAL_BEFORE)
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "base")
        git(self.repo, "checkout", "-q", "-b", "feature")
        put(self.repo, "src/order.ts", FUNCS["beta"] + "\n" + FUNCS["alpha"])
        put(self.repo, "src/from.ts", "export const keep = 'keep this line in the file';\n")
        put(self.repo, "src/to.ts", "export const here = 'this file receives a function';\n" + FUNCS["gamma"])
        (self.repo / "new").mkdir(exist_ok=True)
        git(self.repo, "mv", "old/name.ts", "new/name.ts")
        put(self.repo, "src/layout.ts", SQUEEZED)
        put(self.repo, "src/real.ts", REAL_AFTER)
        put(self.repo, "src/added.ts", "export const added = 1;\n")
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "feature")
        self.base = git(self.repo, "rev-parse", "main")
        self.head = git(self.repo, "rev-parse", "feature")
        self.write_review()

    def write_review(self, **meta):
        review = json.loads(FIXTURE.read_text())
        review["checkout"] = str(self.repo)
        review.setdefault("meta", {}).update(dict({"head_sha": self.head, "base_sha": self.base, "base": "main"}, **meta))
        (self.reviews / (ID + ".json")).write_text(json.dumps(review))

    def ask(self, **kw):
        return ext_host.answer(dict({"v": 2, "op": "mechanical", "caller": "extension", "review_id": ID}, **kw))

    def kinds(self, reply=None):
        reply = reply or self.ask()
        self.assertTrue(reply["ok"], reply)
        return {f["path"]: f["kind"] for f in reply["files"]}


class TestMechanical(Base):
    def test_each_kind_of_mechanical_change_is_found(self):
        kinds = self.kinds()
        self.assertEqual(kinds["new/name.ts"], "renamed")
        self.assertEqual(kinds["src/layout.ts"], "format")
        self.assertEqual(kinds["src/order.ts"], "moved")
        self.assertEqual(kinds["src/from.ts"], "moved")
        self.assertEqual(kinds["src/to.ts"], "moved")

    def test_a_real_edit_and_a_new_file_are_not_mechanical(self):
        kinds = self.kinds()
        self.assertEqual(kinds["src/real.ts"], "")
        self.assertEqual(kinds["src/added.ts"], "")

    def test_sizes_come_from_git(self):
        reply = self.ask()
        by = {f["path"]: f for f in reply["files"]}
        self.assertEqual((by["src/real.ts"]["added"], by["src/real.ts"]["deleted"]), (2, 1))
        self.assertEqual((by["src/added.ts"]["added"], by["src/added.ts"]["deleted"]), (1, 0))
        self.assertEqual(by["new/name.ts"]["old_path"], "old/name.ts")
        self.assertEqual(by["new/name.ts"]["added"] + by["new/name.ts"]["deleted"], 0)
        self.assertEqual(reply["mechanical"], 5)
        self.assertEqual(reply["lines"], sum(f["added"] + f["deleted"] for f in reply["files"] if f["kind"]))
        self.assertEqual((reply["unavailable"], reply["partial"], reply["head"]), ("", False, self.head))

    def test_the_base_is_the_fork_point(self):
        git(self.repo, "checkout", "-q", "main")
        put(self.repo, "later.txt", "main moved on\n")
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "main moves on")
        git(self.repo, "checkout", "-q", "feature")
        self.write_review(base_sha="")
        reply = self.ask()
        self.assertEqual(reply["base"], self.base)
        self.assertNotIn("later.txt", [f["path"] for f in reply["files"]])

    def test_a_base_branch_name_stands_in_for_a_missing_base_commit(self):
        self.write_review(base_sha="")
        self.assertEqual(self.kinds()["src/layout.ts"], "format")

    def test_an_edited_and_moved_function_is_not_called_moved(self):
        put(self.repo, "src/order.ts", FUNCS["beta"].replace("trim()", "trimEnd()") + "\n" + FUNCS["alpha"])
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "edit while moving")
        self.write_review(head_sha=git(self.repo, "rev-parse", "HEAD"))
        self.assertEqual(self.kinds()["src/order.ts"], "")

    def test_the_checkout_is_not_changed(self):
        before = git(self.repo, "status", "--porcelain=v1") + git(self.repo, "rev-parse", "HEAD") + git(self.repo, "for-each-ref")
        self.ask()
        after = git(self.repo, "status", "--porcelain=v1") + git(self.repo, "rev-parse", "HEAD") + git(self.repo, "for-each-ref")
        self.assertEqual(before, after)
        self.assertFalse((self.repo / ".git" / "index.lock").exists())

    def test_the_answer_is_kept_and_then_read_again(self):
        first, second = self.ask(), self.ask()
        self.assertEqual((first["cached"], second["cached"]), (False, True))
        for path in (start.folder() / "cache").iterdir():
            data = json.loads(path.read_text())
            data["at"] = time.time() - 601
            path.write_text(json.dumps(data))
        self.assertFalse(self.ask()["cached"])

    def test_another_head_has_its_own_answer(self):
        self.ask()
        put(self.repo, "src/more.ts", "export const more = 1;\n")
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "more")
        self.write_review(head_sha=git(self.repo, "rev-parse", "HEAD"))
        reply = self.ask()
        self.assertFalse(reply["cached"])
        self.assertIn("src/more.ts", [f["path"] for f in reply["files"]])

    def name_no_checkout(self):
        review = json.loads((self.reviews / (ID + ".json")).read_text())
        review["checkout"] = ""
        (self.reviews / (ID + ".json")).write_text(json.dumps(review))
        return review["meta"]

    def test_a_review_with_no_checkout_and_no_local_clone_says_which_clone_is_missing(self):
        meta = self.name_no_checkout()
        reply = self.ask()
        self.assertTrue(reply["ok"])
        self.assertEqual((reply["files"], reply["mechanical"]), ([], 0))
        self.assertEqual(reply["unavailable"], "No local clone of %s/%s was found under ~/Code." % (meta["owner"], meta["repo"]))

    def test_a_review_with_no_checkout_reads_the_local_clone_of_its_repository(self):
        meta = self.name_no_checkout()
        git(self.repo, "remote", "add", "origin", "git@github.com:%s/%s.git" % (meta["owner"], meta["repo"]))
        clone = self.home / "Code" / "repo"
        os.rename(self.repo, clone)
        reply = self.ask()
        self.assertEqual(reply["unavailable"], "")
        self.assertEqual({f["path"]: f["kind"] for f in reply["files"]}["new/name.ts"], "renamed")

    def test_a_commit_the_checkout_lacks_is_said_and_not_kept(self):
        self.write_review(head_sha="e" * 40)
        reply = self.ask()
        self.assertIn("not in the checkout", reply["unavailable"])
        self.assertEqual(reply["files"], [])
        self.assertFalse((start.folder() / "cache").exists())

    def test_a_missing_base_is_said(self):
        self.write_review(base_sha="", base="nonexistent-branch")
        self.assertIn("base branch is not in the checkout", self.ask()["unavailable"])

    def test_a_hostile_base_name_is_never_passed_to_git(self):
        self.write_review(base_sha="", base="--output=/tmp/should-not-exist")
        self.assertIn("base branch is not in the checkout", self.ask()["unavailable"])
        self.assertFalse(Path("/tmp/should-not-exist").exists())

    def test_the_review_names_no_commit(self):
        self.write_review(head_sha="")
        self.assertIn("names no commit", self.ask()["unavailable"])

    def test_many_files_are_cut_at_the_limit(self):
        for i in range(mechanical.FILES_MAX + 5):
            put(self.repo, "bulk/f%03d.txt" % i, "line %d\n" % i)
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "bulk")
        self.write_review(head_sha=git(self.repo, "rev-parse", "HEAD"))
        reply = self.ask()
        self.assertEqual(len(reply["files"]), mechanical.FILES_MAX)
        self.assertTrue(reply["partial"])

    def test_a_path_with_spaces_and_unicode_reads_whole(self):
        put(self.repo, "dir with space/naïve file.ts", "export const x = 1;\n")
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "odd name")
        self.write_review(head_sha=git(self.repo, "rev-parse", "HEAD"))
        self.assertIn("dir with space/naïve file.ts", self.kinds())

    def test_a_binary_file_has_a_size_of_zero_lines_and_no_kind(self):
        (self.repo / "logo.png").write_bytes(b"\x89PNG\0\0\0binary")
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "binary")
        self.write_review(head_sha=git(self.repo, "rev-parse", "HEAD"))
        row = [f for f in self.ask()["files"] if f["path"] == "logo.png"][0]
        self.assertEqual((row["binary"], row["added"], row["deleted"], row["kind"]), (True, 0, 0, ""))

    def test_only_the_extension_and_github_may_ask(self):
        for caller in (None, "", "page", 7):
            self.assertEqual(self.ask(caller=caller)["state"], "not-allowed")
        self.assertTrue(self.ask(caller="github")["ok"])

    def test_a_missing_review_is_refused(self):
        self.assertEqual(self.ask(review_id="nothing-here")["state"], "review-missing")
        self.assertEqual(self.ask(review_id="../x")["state"], "review-missing")

    def test_the_helper_finds_the_request_by_itself(self):
        self.assertIn("mechanical", ext_host.OPS)

    def test_git_missing_is_said(self):
        os.environ["PATH"] = "/nonexistent"
        reply = self.ask()
        self.assertIn("git is not installed", reply["unavailable"])


if __name__ == "__main__":
    unittest.main()
