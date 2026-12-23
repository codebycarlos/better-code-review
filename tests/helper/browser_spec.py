"""Runs the extension's Playwright specs for the Python tests that wrap them.

With CI set (GitHub Actions sets it), a skipped browser test is a failure, and the tests that only run with
PRR_SHOTS get a second run with it set. They get their own run because PRR_SHOTS also loads GitHub's live
styles, which changes what the other tests click on. Elsewhere, a run with no node, Playwright or Chromium
skips with one line.
"""
import os
import re
import shutil
import subprocess
import tempfile

SHOTS_ONLY = "set PRR_SHOTS to take screenshots"


def count(word, out):
    """The spec reporter's total for one word, or None when the summary has no such line."""
    found = re.search(r"^ℹ %s (\d+)$" % word, out, re.M)
    return int(found.group(1)) if found else None


def node_test(node, specs, timeout, args=(), env=None):
    """One `node --test` run: its exit code, its output and the part of it worth showing on a failure."""
    done = subprocess.run([node, "--test", "--test-reporter=spec", *args, *map(str, specs)], capture_output=True,
                          text=True, encoding="utf-8", timeout=timeout, env=env)
    out = done.stdout + done.stderr
    # the lines that name a failure or a skip come last, so tests/run.sh's tail of the log shows them
    named = "\n".join([line for line in out.splitlines() if line.lstrip().startswith(("✖", "﹣"))][:60])
    return done.returncode, out, out[-3000:] + "\n" + named


def run(case, specs, what, timeout):
    in_ci = bool(os.environ.get("CI"))
    node = shutil.which("node")
    if not node:
        (case.fail if in_ci else case.skipTest)("node is not installed, so %s did not run" % what)
    code, out, report = node_test(node, specs, timeout)
    skipped = re.search(r"# (Playwright is not installed[^\n]*|no Chromium found[^\n]*)", out)
    if not in_ci and skipped and count("pass", out) == 0:
        case.skipTest("%s did not run: %s" % (what, skipped.group(1)))
    case.assertEqual(code, 0, report)
    case.assertEqual(count("fail", out), 0, report)
    if not in_ci:
        return
    shots = re.findall(r"^\s*﹣ (.+) \([\d.]+ms\) # %s$" % SHOTS_ONLY, out, re.M)
    case.assertEqual(count("skipped", out), len(shots), "browser tests were skipped in CI\n" + report)
    if not shots:
        return
    with tempfile.TemporaryDirectory() as folder:
        # re.escape also escapes spaces, which JavaScript's unicode patterns refuse
        only = ["--test-name-pattern=^%s$" % re.escape(name).replace("\\ ", " ") for name in sorted(set(shots))]
        code, out, report = node_test(node, specs, timeout, only, dict(os.environ, PRR_SHOTS=folder))
    case.assertEqual(code, 0, report)
    case.assertEqual(count("fail", out), 0, report)
    case.assertEqual(count("skipped", out), 0, "screenshot tests were skipped in CI\n" + report)
    case.assertGreaterEqual(count("pass", out) or 0, len(shots), "screenshot tests did not all run\n" + report)
