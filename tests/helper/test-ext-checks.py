"""The helper's pr_checks (helper/ops/checks.py). `gh` is a stand-in script first on PATH that answers from a table, so GitHub is never reached."""
import json
import os
import stat
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "helper"))

import host as ext_host  # noqa: E402
from ops import HostError, checks, start  # noqa: E402

HEAD = "a" * 40
STUB = """#!/usr/bin/env python3
import json, os, sys
table = json.load(open(os.environ["GH_TABLE"]))
line = " ".join(sys.argv[1:])
with open(os.environ["GH_CALLS"], "a") as f:
    f.write(line + "\\n")
best = ""
for key in table:
    starts = line.startswith(key)
    longer = len(key) > len(best)
    if starts:
        best = key if longer else best
if not best:
    sys.stderr.write("no stub for " + line + "\\n")
    sys.exit(1)
row = table[best]
is_map = isinstance(row, dict)
failing = is_map and "fail" in row
wrapped = is_map and "out" in row
if failing:
    sys.stderr.write(row["fail"] + "\\n")
    sys.exit(row.get("code", 1))
body = row["out"] if wrapped else row
print(json.dumps(body))
sys.exit(row.get("code", 0) if wrapped else 0)
"""


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(os.path.realpath(self.tmp.name))
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.calls = self.root / "calls.txt"
        self.table_file = self.root / "table.json"
        old = os.environ.copy()
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
        os.environ.update(PATH=str(self.bin) + os.pathsep + "/usr/bin" + os.pathsep + "/bin", GH_TABLE=str(self.table_file), GH_CALLS=str(self.calls),
                          PR_REVIEW_WORK_DIR=str(self.root / "state"))
        old_extra = start.EXTRA_PATH
        start.EXTRA_PATH = ()
        self.addCleanup(lambda: setattr(start, "EXTRA_PATH", old_extra))
        stub = self.bin / "gh"
        stub.write_text(STUB.replace("#!/usr/bin/env python3", "#!" + sys.executable))
        stub.chmod(stub.stat().st_mode | stat.S_IEXEC)
        self.table = {}
        self.save()

    def save(self):
        self.table_file.write_text(json.dumps(self.table))

    def given(self, table):
        self.table = table
        self.save()

    def asked(self):
        return self.calls.read_text().splitlines() if self.calls.exists() else []

    def ask(self, op, **kw):
        return ext_host.answer(dict({"v": 2, "op": op, "caller": "extension", "owner": "acme", "repo": "widgets", "pr": "7"}, **kw))


def check(name, bucket, workflow="CI", link="https://github.com/acme/widgets/actions/runs/1/job/2"):
    return {"name": name, "bucket": bucket, "state": bucket.upper(), "workflow": workflow, "link": link}


def build(workflow, conclusion, run_id, status="completed"):
    return {"workflowName": workflow, "status": status, "conclusion": conclusion, "databaseId": run_id}


VIEW = {"baseRefName": "main", "headRefOid": HEAD}
RUNS = "run list --repo acme/widgets --branch main"


class TestChecks(Base):
    def table_for(self, checks_list, runs=(), jobs=None):
        table = {"pr view 7 --repo acme/widgets --json baseRefName,headRefOid": VIEW,
                 "pr checks 7 --repo acme/widgets": {"out": checks_list, "code": 1},
                 RUNS: list(runs)}
        for run_id, rows in (jobs or {}).items():
            table["run view %s --repo acme/widgets --json jobs" % run_id] = {"jobs": rows}
        self.given(table)

    def test_failed_first_then_pending_passed_skipped(self):
        self.table_for([check("z-pass", "pass"), check("skip", "skipping"), check("a-fail", "fail"), check("wait", "pending"), check("stop", "cancel")])
        reply = self.ask("pr_checks")
        self.assertTrue(reply["ok"], reply)
        self.assertEqual([c["state"] for c in reply["checks"]], ["failed", "cancelled", "pending", "passed", "skipped"])
        self.assertEqual(reply["counts"], {"failed": 1, "cancelled": 1, "pending": 1, "passed": 1, "skipped": 1, "total": 5, "inherited": 0})
        self.assertEqual((reply["base"], reply["head"], reply["unavailable"], reply["cached"]), ("main", HEAD, "", False))

    def test_a_red_check_that_was_red_on_the_base_branch_is_inherited(self):
        self.table_for([check("eslint", "fail", "Lint")], runs=[build("Lint", "failure", 55)],
                       jobs={55: [{"name": "eslint", "conclusion": "failure"}, {"name": "other", "conclusion": "success"}]})
        row = self.ask("pr_checks")["checks"][0]
        self.assertIs(row["inherited"], True)
        self.assertIn("also failed on main", row["note"])
        self.assertIn("probably did not cause it", row["note"])

    def test_a_check_that_passed_on_the_base_branch_is_this_pull_requests_own(self):
        self.table_for([check("eslint", "fail", "Lint"), check("cypress", "fail", "E2E")], runs=[build("Lint", "failure", 55), build("E2E", "success", 56)],
                       jobs={55: [{"name": "eslint", "conclusion": "success"}]})
        rows = {r["name"]: r for r in self.ask("pr_checks")["checks"]}
        self.assertIs(rows["eslint"]["inherited"], False)
        self.assertIs(rows["cypress"]["inherited"], False)
        self.assertIn("probably broke it", rows["cypress"]["note"])

    def test_the_newest_finished_build_decides_and_unfinished_ones_are_skipped(self):
        runs = [build("Lint", "", 70, "in_progress"), build("Lint", "failure", 55), build("Lint", "success", 40)]
        self.table_for([check("eslint", "fail", "Lint")], runs=runs, jobs={55: [{"name": "eslint", "conclusion": "failure"}]})
        self.assertIs(self.ask("pr_checks")["checks"][0]["inherited"], True)
        self.assertFalse(any("run view 70" in c for c in self.asked()))

    def test_nothing_to_compare_with_is_said_in_plain_words(self):
        self.table_for([check("eslint", "fail", "Lint")])
        row = self.ask("pr_checks")["checks"][0]
        self.assertEqual((row["inherited"], row["note"]), (None, "No recent finished build of Lint on main to compare with."))

    def test_a_check_missing_from_the_failed_base_build_is_not_guessed(self):
        self.table_for([check("eslint", "fail", "Lint")], runs=[build("Lint", "failure", 55)], jobs={55: [{"name": "other", "conclusion": "failure"}]})
        row = self.ask("pr_checks")["checks"][0]
        self.assertEqual(row["inherited"], None)
        self.assertIn("this check is not in it", row["note"])

    def test_a_cancelled_base_build_has_nothing_to_compare(self):
        self.table_for([check("eslint", "fail", "Lint")], runs=[build("Lint", "cancelled", 55)])
        row = self.ask("pr_checks")["checks"][0]
        self.assertEqual(row["inherited"], None)
        self.assertIn("ended as cancelled", row["note"])

    def test_the_base_branch_is_read_only_when_something_failed(self):
        self.table_for([check("eslint", "pass")])
        self.ask("pr_checks")
        self.assertFalse(any(c.startswith("run ") for c in self.asked()))

    def test_only_a_few_builds_are_opened(self):
        names = ["w%d" % i for i in range(7)]
        runs = [build(n, "failure", 100 + i) for i, n in enumerate(names)]
        self.table_for([check("job", "fail", n) for n in names], runs=runs, jobs={100 + i: [{"name": "job", "conclusion": "failure"}] for i in range(7)})
        reply = self.ask("pr_checks")
        self.assertEqual(sum(1 for c in self.asked() if c.startswith("run view")), checks.JOBS_READ)
        self.assertEqual(sum(1 for r in reply["checks"] if r["inherited"] is True), checks.JOBS_READ)

    def test_a_failed_run_list_leaves_a_note_and_the_checks(self):
        self.table_for([check("eslint", "fail", "Lint")])
        self.table[RUNS] = {"fail": "HTTP 500", "code": 1}
        self.save()
        reply = self.ask("pr_checks")
        self.assertEqual(len(reply["checks"]), 1)
        self.assertIn("Could not read the last builds of main", reply["checks"][0]["note"])

    def test_a_link_that_is_not_github_is_dropped(self):
        self.table_for([check("a", "pass", link="javascript:alert(1)"), check("b", "pass", link="https://evil.example/x"), check("c", "pass")])
        links = {c["name"]: c["link"] for c in self.ask("pr_checks")["checks"]}
        self.assertEqual((links["a"], links["b"]), ("", ""))
        self.assertTrue(links["c"].startswith("https://github.com/"))

    def test_no_checks_yet_is_an_empty_list_not_an_error(self):
        self.table_for([])
        self.table["pr checks 7 --repo acme/widgets"] = {"fail": "no checks reported on the 'x' branch", "code": 1}
        self.save()
        reply = self.ask("pr_checks")
        self.assertEqual((reply["ok"], reply["checks"], reply["unavailable"]), (True, [], ""))

    def test_the_answer_is_kept_for_a_minute(self):
        self.table_for([check("a", "pass")])
        first = self.ask("pr_checks")
        count = len(self.asked())
        second = self.ask("pr_checks")
        self.assertEqual((first["cached"], second["cached"]), (False, True))
        self.assertEqual(len(self.asked()), count)
        self.assertEqual(second["checks"], first["checks"])

    def test_an_old_answer_is_read_again(self):
        self.table_for([check("a", "pass")])
        self.ask("pr_checks")
        for path in (start.folder() / "cache").iterdir():
            data = json.loads(path.read_text())
            data["at"] = time.time() - 61
            path.write_text(json.dumps(data))
        count = len(self.asked())
        self.assertFalse(self.ask("pr_checks")["cached"])
        self.assertGreater(len(self.asked()), count)

    def test_another_pull_request_has_its_own_cache(self):
        self.table_for([check("a", "pass")])
        self.table["pr view 8 --repo acme/widgets --json baseRefName,headRefOid"] = VIEW
        self.table["pr checks 8 --repo acme/widgets"] = {"out": [check("b", "fail")], "code": 1}
        self.save()
        self.ask("pr_checks")
        other = self.ask("pr_checks", pr="8")
        self.assertEqual((other["cached"], other["checks"][0]["name"]), (False, "b"))

    def test_gh_missing_is_a_normal_reply_and_is_not_kept(self):
        os.environ["PATH"] = str(self.root / "no-gh")   # /usr/bin holds a real gh on Linux
        reply = self.ask("pr_checks")
        self.assertTrue(reply["ok"])
        self.assertIn("gh is not installed", reply["unavailable"])
        self.assertEqual(reply["checks"], [])
        self.assertFalse((start.folder() / "cache").exists())

    def test_gh_signed_out_gives_gh_own_line(self):
        self.given({"pr view": {"fail": "You are not logged into any GitHub hosts. Run gh auth login.", "code": 4}})
        self.assertIn("not logged into", self.ask("pr_checks")["unavailable"])

    def test_hostile_names_are_cut(self):
        self.table_for([check("n" * 900, "pass", workflow="w\n" * 300)])
        row = self.ask("pr_checks")["checks"][0]
        self.assertEqual(len(row["name"]), 200)
        self.assertLessEqual(len(row["workflow"]), 200)

    def test_only_the_extension_and_github_may_ask(self):
        for caller in (None, "", "page", 7):
            self.assertEqual(self.ask("pr_checks", caller=caller)["state"], "not-allowed")

    def test_a_bad_target_is_refused(self):
        self.assertEqual(self.ask("pr_checks", pr="x")["state"], "bad-message")
        self.assertEqual(self.ask("pr_checks", owner="a b")["state"], "bad-message")

    def test_the_helper_finds_the_requests_by_itself(self):
        self.assertIn("pr_checks", ext_host.OPS)
        self.assertNotIn("pr_stack", ext_host.OPS)
        with self.assertRaises(HostError):
            checks.pr_checks({"caller": "page", "owner": "a", "repo": "b", "pr": "1"})


if __name__ == "__main__":
    unittest.main()
