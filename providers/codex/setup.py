#!/usr/bin/env python3
"""Registers this sample with Google Chrome, and undoes it. usage: setup.py EXTENSION_ID | --remove"""
import os
import re
import shlex
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "helper"))

import provider  # noqa: E402

NAME = "com.better_code_review.codex"
LAUNCHER = provider.DATA / "host"
COPY = provider.DATA / "provider.py"
RULEBOOK = provider.DATA / "rulebook.py"


def manifest():
    base = "Library/Application Support/Google/Chrome" if sys.platform == "darwin" else ".config/google-chrome"
    return Path.home() / base / "NativeMessagingHosts" / (NAME + ".json")


def install(extension_id):
    provider.DATA.mkdir(parents=True, exist_ok=True)
    (provider.DATA / "conventions").mkdir(exist_ok=True)
    shutil.copy(provider.__file__, COPY)
    shutil.copy(provider.rulebook.__file__, RULEBOOK)
    lines = ["#!/bin/sh", "PATH=%s; export PATH" % shlex.quote(provider.search_path())]
    if os.environ.get("CODEX_HOME"):
        lines.append("CODEX_HOME=%s; export CODEX_HOME" % shlex.quote(os.environ["CODEX_HOME"]))
    lines.append('exec %s %s "$@"' % (shlex.quote(sys.executable), shlex.quote(str(COPY))))
    LAUNCHER.write_text("\n".join(lines) + "\n", encoding="utf-8")
    LAUNCHER.chmod(0o755)
    provider.write_json(manifest(), {"name": NAME, "description": "Codex sample for Better Code Review",
                                     "path": str(LAUNCHER), "type": "stdio",
                                     "allowed_origins": ["chrome-extension://%s/" % extension_id]})
    print("Connected as codex. Your conventions: %s" % (provider.DATA / "conventions"))


def remove():
    for path in (manifest(), LAUNCHER, COPY, RULEBOOK):
        if path.exists():
            path.unlink()
    print("Disconnected. Your conventions and reviews are still in %s" % provider.DATA)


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
