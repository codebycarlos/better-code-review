#!/usr/bin/env python3
"""Fails when a blocked word is in a file, a file name or the Git history. The list is never in the repository.

It reads the BLOCKED_WORDS environment variable (a CI secret), or else ~/.config/ai-pr-review/blocked-words.txt
(another path: BLOCKED_WORDS_FILE). One entry per line, # starts a comment, matching ignores case, and a line
starting with re: is a regular expression. A missing or empty list fails. The words are never printed.
"""
import os
import re
import subprocess
import sys


def patterns():
    text = os.environ.get("BLOCKED_WORDS", "")
    if not text.strip():
        path = os.path.expanduser(os.environ.get("BLOCKED_WORDS_FILE") or "~/.config/ai-pr-review/blocked-words.txt")
        try:
            with open(path, encoding="utf-8") as f:
                text = f.read()
        except OSError:
            sys.exit("blocked words: no list. Set BLOCKED_WORDS or write %s." % path)
    lines = [line.strip() for line in text.splitlines()]
    found = [re.compile(w[3:] if w.startswith("re:") else re.escape(w), re.I) for w in lines if w and not w.startswith("#")]
    if not found:
        sys.exit("blocked words: the list is empty.")
    return found


def git(*args):
    return subprocess.run(["git", *args], capture_output=True, check=True).stdout.decode("utf-8", "replace")


def main():
    words = patterns()
    hit = lambda text: any(w.search(text) for w in words)
    bad = []
    os.chdir(git("rev-parse", "--show-toplevel").strip())
    for name in git("ls-files", "-z", "-co", "--exclude-standard").split("\0"):
        if not name or not os.path.isfile(name):
            continue
        if hit(name):
            bad.append("file name: %s" % name)
        with open(name, "rb") as f:
            text = f.read().decode("utf-8", "replace")
        bad += ["%s:%d" % (name, n) for n, line in enumerate(text.split("\n"), 1) if hit(line)]
    if git("rev-list", "--all").strip():
        if git("rev-parse", "--is-shallow-repository").strip() == "true":
            sys.exit("blocked words: the history is cut short. Fetch all of it.")
        commit = ""
        # authors, messages, file names and every changed line of every commit on every branch
        log = git("log", "--all", "-p", "-m", "--text", "--no-textconv", "--format=commit:%H%n%an <%ae>%n%cn <%ce>%n%B")
        for line in log.split("\n"):
            if line.startswith("commit:"):
                commit = line[7:19]
            elif hit(line):
                bad.append("commit %s" % commit)
    for where in sorted(set(bad)):
        print(where)
    print("blocked words: %s" % ("%d places" % len(set(bad)) if bad else "none found"))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
