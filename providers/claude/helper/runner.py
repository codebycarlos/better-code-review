#!/usr/bin/env python3
"""Runs one review in its own process, so that Chrome can quit. usage: runner.py <review id>"""
import os
import sys
import tempfile
import threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import reviews  # noqa: E402
from common import ROOT, Failure, claude_args, claude_failure, manifest, run_claude  # noqa: E402

# The skill's own command line needs the Bash tool. This hook refuses every call Claude makes with it,
# and does not see that command line.
NO_CALLS = {"hooks": {"PreToolUse": [{"matcher": "*", "hooks": [
    {"type": "command", "command": "echo 'The review has already run. Use no tools.' >&2; exit 2"}]}]}}


def main(review_id):
    reviews.remember(review_id, os.getpid())
    record, job = reviews.paths(review_id)[:2]
    limit = reviews.limit_seconds()
    command = manifest()["name"] + ":review"
    over = threading.Event()

    def too_long():
        over.set()
        pids = reviews.tree(os.getpid())
        reviews.save(review_id, state="failed", message="The review passed its time limit and was ended.")
        reviews.end(pids)

    timer = threading.Timer(limit, too_long)
    timer.daemon = True
    timer.start()
    milliseconds = str(int(limit * 1000) + 60000)
    message = "Claude ended before the review finished. Run it again."
    try:
        script = 'Bash(python3 "%s/scripts/review.py" *)' % ROOT
        args = claude_args("Bash", NO_CALLS) + ["--plugin-dir", str(ROOT), "--allowedTools", script]
        with tempfile.TemporaryDirectory() as empty:
            _, result, err = run_claude(args, "/%s %s" % (command, job), empty, limit + 30,
                                        {"BASH_DEFAULT_TIMEOUT_MS": milliseconds, "BASH_MAX_TIMEOUT_MS": milliseconds,
                                         "CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS": "0", "BCR_REVIEW_ID": review_id}, group=False)
        print(str(result.get("result", ""))[:2000], err[-4000:], file=sys.stderr)
        if not result or result.get("is_error"):
            message = str(claude_failure(result, err))
    except Failure as failure:
        message = str(failure)
    finally:
        if over.is_set():
            timer.join()
        else:
            timer.cancel()
            reviews.save(review_id, state="failed", message=message[:200])


if __name__ == "__main__":
    main(sys.argv[1])
