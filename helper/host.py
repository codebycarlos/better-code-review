#!/usr/bin/env python3
"""The helper the Chrome extension talks to (stdlib only), started by Chrome through native messaging.

The launcher that `./install` writes runs the installed copy of this file. Chrome sends length-prefixed
JSON on stdin and reads length-prefixed JSON from stdout. The helper reads saved reviews (REVIEW_RUNS_DIR, else
~/.local/share/ai-pr-review/reviews) and never returns pr.diff. The requests are in
extension/CONTRACT.md; each module of ops/ holds the requests of one job, and OPS below collects them.

A request for your AI (interface/INTERFACE.md) is passed to an adapter program: one in adapters/ for Claude or Codex,
or your own in ~/.local/share/better-code-review/adapters/<name>/adapter.
"""
import importlib
import json
import os
import pkgutil
import re
import shutil
import signal
import struct
import subprocess
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from ops import PROTOCOL, HostError  # noqa: E402
import ops  # noqa: E402
from ops import checklist, shared, start  # noqa: E402

MAX_REPLY = 1000 * 1000                      # Chrome refuses a reply over 1 MB
MAX_AI_REQUEST = 16 * 1000 * 1000            # what goes to an adapter may be far larger than the helper's own requests
BUILT_IN = ("claude", "codex")
TOOLS = ("gh", "python3")


def extension_version():
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "extension", "manifest.json"), encoding="utf-8") as f:
            return str(json.load(f).get("version", ""))
    except (OSError, ValueError):
        return ""


def mismatch_detail(sent):
    """What to do when the extension and this helper speak different contracts."""
    if type(sent) is int and sent < PROTOCOL:
        return ("Your helper is newer than this extension. Restart Chrome to update the extension, "
                "then reload this page.")
    return "This needs a newer helper. To update it, open Preferences, then Helper."


def hello(msg):
    """Which contract and extension version this helper belongs to, how the AI reviewer is set up, and which tools it finds on its PATH."""
    version = extension_version()
    return {"protocol": PROTOCOL, "host_version": version, "extension_version": version,
            "commands": start.commands()[0],
            "tools": {name: bool(shutil.which(name, path=start.search_path())) for name in TOOLS},
            "ais": checklist.ais(),
            "shared": list(shared.FIELDS)}


def collect_ops():
    """hello, and the OPS of every module in ops/ (comments, local, pending, reviews, and any added later)."""
    found = {"hello": hello}
    for info in sorted(pkgutil.iter_modules(ops.__path__), key=lambda i: i.name):
        module = importlib.import_module("ops." + info.name)
        for name, handler in (getattr(module, "OPS", None) or {}).items():
            if name in found:
                raise RuntimeError("request %s is defined twice (ops.%s)" % (name, info.name))
            found[name] = handler
    return found


OPS = collect_ops()


def answer(msg):
    """One reply for one request. Never raises: a failure becomes {ok: false, state, detail}."""
    base = {"v": PROTOCOL}
    try:
        if not isinstance(msg, dict) or msg.get("v") != PROTOCOL:
            return dict(base, ok=False, state="protocol", detail=mismatch_detail(msg.get("v") if isinstance(msg, dict) else None))
        op = msg.get("op")
        handler = OPS.get(op) if isinstance(op, str) else None
        if handler is None:
            return dict(base, ok=False, state="bad-op", detail=str(msg.get("op"))[:40])
        return dict(base, ok=True, **handler(msg))
    except HostError as err:
        return dict(base, ok=False, state=err.state, detail=err.detail[:200])
    except Exception as err:  # a bug in the helper must reach the extension as one line, not as a dead process
        return dict(base, ok=False, state="host-error", detail=("%s: %s" % (type(err).__name__, err))[:200])


END = object()          # the input ended or a message was cut short
BAD = object()          # a body that is not JSON (JSON null and the text "bad" are real messages, answered as bad ones)
TOO_BIG = object()      # a header that claims more than MAX_REPLY bytes: the body is never read


def adapter(name):
    """The command for the adapter of this name, or None."""
    if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9_]{1,40}", name):
        return None
    if name in BUILT_IN:
        return [sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "adapters", name, "helper", "adapter.py")]
    own = os.path.expanduser(os.path.join("~", ".local", "share", "better-code-review", "adapters", name, "adapter"))
    return [own] if os.path.isfile(own) and os.access(own, os.X_OK) else None


def failed(code, message):
    return {"ok": False, "error": {"code": code, "message": message}, "interface": 1}


def relay(msg, stdout):
    """Hands one AI request to its adapter and passes the answer back. Closing our input closes the adapter's, which cancels."""
    command = adapter(msg.get("ai"))
    if not command:
        name = msg.get("ai")
        own = (" If you are adding your own, its program goes at ~/.local/share/better-code-review/adapters/%s/adapter." % name
               if isinstance(name, str) and re.fullmatch(r"[a-z0-9_]{1,40}", name) else "")
        return send(stdout, failed("missing", "That AI is not set up on this computer. Open Preferences, then Your AI, to choose another." + own))
    body = json.dumps({k: v for k, v in msg.items() if k != "ai"}, ensure_ascii=False).encode("utf-8", errors="replace")
    try:
        group = os.name == "posix"
        child = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, start_new_session=group)

        def stop(how):
            try:
                os.killpg(child.pid, how) if group else child.kill()
            except OSError:
                pass

        signal.signal(signal.SIGTERM, lambda *_: stop(signal.SIGTERM))
        child.stdin.write(struct.pack("=I", len(body)) + body)
        child.stdin.flush()

        def watch():
            while os.read(0, 4096):
                pass
            try:
                child.stdin.close()
            except OSError:
                pass
            # Chrome kills us about 2 seconds after closing our input, so an adapter that ignores it is stopped first
            try:
                child.wait(1)
            except subprocess.TimeoutExpired:
                stop(signal.SIGTERM)
                try:
                    child.wait(0.5)
                except subprocess.TimeoutExpired:
                    stop(getattr(signal, "SIGKILL", signal.SIGTERM))

        threading.Thread(target=watch, daemon=True).start()
        head = child.stdout.read(4)
        answer = json.loads(child.stdout.read(struct.unpack("=I", head)[0]))
    except (OSError, ValueError, struct.error):
        answer = failed("failed", "Your AI did not answer. Try again.")
    send(stdout, answer)


def read_message(stream):
    """The next request, END at the end of the input or when it is cut short, BAD for a body that is not JSON, TOO_BIG for a body over the limit.
    Only a request for an adapter may be over MAX_REPLY."""
    head = stream.read(4)
    if len(head) < 4:
        return END
    size = struct.unpack("<I", head)[0]
    if size > MAX_AI_REQUEST:
        return TOO_BIG
    body = stream.read(size)
    if len(body) < size:
        return TOO_BIG if size > MAX_REPLY else END
    try:
        msg = json.loads(body.decode("utf-8"))
        return TOO_BIG if size > MAX_REPLY and not (isinstance(msg, dict) and "interface" in msg) else msg
    except (ValueError, RecursionError):      # a message nested 100 000 deep is bad, not a crash
        return BAD


def send(stream, obj):
    data = json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8", errors="replace")
    if len(data) >= MAX_REPLY:
        data = json.dumps({"v": PROTOCOL, "ok": False, "state": "host-error", "detail": "The reply was over 1 MB."}).encode("utf-8")
    stream.write(struct.pack("<I", len(data)) + data)
    stream.flush()


def main():
    os.umask(0o077)
    if sys.argv[1:2] == ["mcp"]:      # Chrome passes the extension's address here instead
        import mcp
        return mcp.serve()
    stdin, stdout = sys.stdin.buffer, sys.stdout.buffer
    while True:
        msg = read_message(stdin)
        if msg is END:
            return 0
        if msg is TOO_BIG:      # the rest of the stream cannot be told apart from the body, so say so once and stop
            send(stdout, {"v": PROTOCOL, "ok": False, "state": "bad-message", "detail": "The message is over 1 MB."})
            return 0
        if msg is BAD:
            send(stdout, {"v": PROTOCOL, "ok": False, "state": "bad-message", "detail": "The message is not JSON."})
            continue
        if isinstance(msg, dict) and "interface" in msg:
            relay(msg, stdout)
            return 0
        send(stdout, answer(msg))


if __name__ == "__main__":
    sys.exit(main())
