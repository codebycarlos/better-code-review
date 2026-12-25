#!/usr/bin/env python3
"""Registers the helper with Chrome, and undoes it.

usage: setup.py <extension id> | --remove | --refresh
Chrome gets a copy of this plugin in the data folder, because an update moves the plugin's own folder.
"""
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "helper"))

import reviews  # noqa: E402
from common import DATA, HOST_NAME, ROOT, Failure, config, find, gh, manifest, read_json, search_path, write_json  # noqa: E402

# (macOS folder under ~/Library/Application Support, Linux folder under ~/.config, always written)
BROWSERS = (("Google/Chrome", "google-chrome", True), ("Chromium", "chromium", False),
            ("Microsoft Edge", "microsoft-edge", False), ("BraveSoftware/Brave-Browser", "BraveSoftware/Brave-Browser", False))
LAUNCHER = DATA / "host"


def manifests():
    for mac, linux, always in BROWSERS:
        base = Path.home() / ("Library/Application Support/" + mac if sys.platform == "darwin" else ".config/" + linux)
        yield base / "NativeMessagingHosts" / (HOST_NAME + ".json"), always or base.is_dir()


def copy_plugin():
    target = DATA / "app" / manifest()["version"]
    if ROOT != target:
        shutil.rmtree(target, ignore_errors=True)
        shutil.copytree(ROOT, target, ignore=shutil.ignore_patterns("tests", "__pycache__", ".DS_Store"))
    return target


def write_launcher(app, saved):
    account = saved.get("claude_config_dir")
    lines = ["#!/bin/sh", "PATH=%s" % shlex.quote(saved["path"]), "export PATH",
             "CLAUDE_CONFIG_DIR=%s; export CLAUDE_CONFIG_DIR" % shlex.quote(account) if account else "unset CLAUDE_CONFIG_DIR",
             'exec %s %s "$@"' % (shlex.quote(sys.executable), shlex.quote(str(app / "helper" / "host.py")))]
    temp = LAUNCHER.with_name(".host.new")
    temp.write_text("\n".join(lines) + "\n", encoding="utf-8")
    temp.chmod(0o755)
    temp.replace(LAUNCHER)


def keep_two(app):
    others = sorted((p for p in (DATA / "app").iterdir() if p != app), key=lambda p: p.stat().st_mtime)
    for old in others[:-1]:
        shutil.rmtree(old, ignore_errors=True)


def signed_in(label, check, fix):
    try:
        check()
        return "%s: signed in" % label
    except (Failure, OSError, subprocess.SubprocessError):
        return "%s: not ready. %s" % (label, fix)


def claude_status():
    subprocess.run([find("claude"), "auth", "status"], check=True, capture_output=True, timeout=30)


def install(extension_id):
    if not re.fullmatch(r"[a-p]{32}", extension_id):
        print("Give the extension's ID, from its Preferences: 32 letters. Example:\n  /%s:setup abcdefghijklmnopabcdefghijklmnop"
              % manifest()["name"])
        return
    if sys.platform not in ("darwin", "linux"):
        print("This sample works on macOS and Linux only.")
        return
    if reviews.running_any():
        print("A review is running. Wait for it, or stop it, then run setup again.")
        return
    DATA.mkdir(parents=True, exist_ok=True)
    saved = {"extension_id": extension_id, "path": search_path(), "claude_config_dir": os.environ.get("CLAUDE_CONFIG_DIR", ""),
             "version": manifest()["version"]}
    write_json(DATA / "config.json", dict(read_json(DATA / "config.json") or {}, **saved))
    app = copy_plugin()
    write_launcher(app, saved)
    keep_two(app)
    conventions = DATA / "conventions"
    if not conventions.exists():
        shutil.copytree(ROOT / "conventions", conventions)
    for path, wanted in manifests():
        if wanted:
            write_json(path, {"name": HOST_NAME, "description": "Claude sample for Better Code Review", "path": str(LAUNCHER),
                              "type": "stdio", "allowed_origins": ["chrome-extension://%s/" % extension_id]})
    print("Chrome: connected as %s" % HOST_NAME)
    print(signed_in("GitHub", lambda: gh(["auth", "status", "--hostname", "github.com"]), "Run: gh auth login"))
    print(signed_in("Claude", claude_status, "Type: /login"))
    print("Your conventions: %s" % conventions)
    print("Now open the extension's Preferences, open Your AI, pick Claude and press Connect. Then reload your pull request page.")


def refresh():
    saved = read_json(DATA / "config.json") or {}
    if not LAUNCHER.is_file() or "path" not in saved or saved.get("version") == manifest()["version"] or reviews.running_any():
        return
    app = copy_plugin()
    write_launcher(app, saved)
    keep_two(app)
    write_json(DATA / "config.json", dict(saved, version=manifest()["version"]))


def remove():
    if reviews.running_any():
        print("A review is running. Wait for it, or stop it, then run this again.")
        return
    for path, _ in manifests():
        if str((read_json(path) or {}).get("path", "")) == str(LAUNCHER):
            path.unlink()
    LAUNCHER.unlink(missing_ok=True)
    shutil.rmtree(DATA / "app", ignore_errors=True)
    print("Disconnected from Chrome. Your conventions and reviews are still in %s" % DATA)


def main(argument):
    if argument == "--refresh":
        try:
            refresh()
        except (OSError, ValueError) as err:
            print(err, file=sys.stderr)
        return
    try:
        remove() if argument == "--remove" else install(argument.strip())
    except (OSError, Failure) as err:
        print("Setup could not finish: %s" % err)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "")
