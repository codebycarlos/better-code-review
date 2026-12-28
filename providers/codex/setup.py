#!/usr/bin/env python3
"""Registers this sample with Google Chrome, and undoes it. usage: setup.py EXTENSION_ID | --remove"""
import os
import re
import shlex
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "helper"))

import common  # noqa: E402

NAME = "com.better_code_review.codex"
LAUNCHER = common.DATA / "host"
HERE = Path(__file__).resolve().parent
PROGRAM = common.DATA / "program"
COPY = PROGRAM / "helper" / "provider.py"
BEFORE = (common.DATA / "provider.py", common.DATA / "rulebook.py")  # where version 0.1.0 put its files


def manifest():
    base = "Library/Application Support/Google/Chrome" if sys.platform == "darwin" else ".config/google-chrome"
    return Path.home() / base / "NativeMessagingHosts" / (NAME + ".json")


def remove_program():
    shutil.rmtree(PROGRAM, ignore_errors=True)
    for path in BEFORE:
        if path.exists():
            path.unlink()


def install(extension_id):
    common.DATA.mkdir(parents=True, exist_ok=True)
    (common.DATA / "conventions").mkdir(exist_ok=True)
    remove_program()
    for folder in ("helper", "prompts"):
        shutil.copytree(HERE / folder, PROGRAM / folder, ignore=shutil.ignore_patterns("__pycache__"))
    lines = ["#!/bin/sh", "PATH=%s; export PATH" % shlex.quote(common.search_path())]
    if os.environ.get("CODEX_HOME"):
        lines.append("CODEX_HOME=%s; export CODEX_HOME" % shlex.quote(os.environ["CODEX_HOME"]))
    lines.append('exec %s %s "$@"' % (shlex.quote(sys.executable), shlex.quote(str(COPY))))
    LAUNCHER.write_text("\n".join(lines) + "\n", encoding="utf-8")
    LAUNCHER.chmod(0o755)
    common.write_json(manifest(), {"name": NAME, "description": "Codex sample for Better Code Review",
                                   "path": str(LAUNCHER), "type": "stdio",
                                   "allowed_origins": ["chrome-extension://%s/" % extension_id]})
    print("Codex is set up. Your conventions: %s\nNow open the extension's Preferences, choose Codex under Your AI and press Connect." % (common.DATA / "conventions"))


def remove():
    for path in (manifest(), LAUNCHER):
        if path.exists():
            path.unlink()
    remove_program()
    print("Disconnected. Your conventions and reviews are still in %s" % common.DATA)


if __name__ == "__main__":
    argument = sys.argv[1] if len(sys.argv) == 2 else ""
    if sys.platform not in ("darwin", "linux"):
        sys.exit("This sample works on macOS and Linux only.")
    if argument == "--remove":
        remove()
    elif re.fullmatch(r"[a-p]{32}", argument):
        install(argument)
    else:
        sys.exit(__doc__)
