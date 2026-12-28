"""The settings file, ~/.config/ai-pr-review/settings.json, which holds what Preferences holds.

The helper reads it, writes it and opens it. The path is fixed: no request names a file or a program. The extension checks
each value (extension/lib/settings-file.ts). A file that is not a JSON object is never overwritten, and keys the extension
does not know are kept.
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import shutil

from ops import HostError

SHOWN = "~/.config/ai-pr-review/settings.json"
LIMIT = 64 * 1024
TEXTS = ("editor", "link", "sounds_like")
MAPS = ("folders", "prompts")
SWITCHES = ("improve", "ask", "draft_reply", "check_ai", "hide_copilot", "codespace_menu")


def path():
    return os.path.expanduser(SHOWN)


def check_caller(msg, op):
    if msg.get("caller") not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def read():
    """What the file holds now. `rev` changes with its bytes, and `problem` says why it cannot be used."""
    found = {"path": path(), "shown": SHOWN, "exists": False, "rev": "", "data": {}, "problem": ""}
    try:
        with open(path(), "rb") as f:
            raw = f.read(LIMIT + 1)
    except FileNotFoundError:
        return found
    except OSError as err:
        return dict(found, exists=True, problem="It cannot be read (%s)." % type(err).__name__)
    found.update(exists=True, rev=hashlib.sha256(raw).hexdigest())
    if len(raw) > LIMIT:
        return dict(found, problem="It is over 64 KB.")
    try:
        data = json.loads(raw.decode("utf-8-sig"))
    except json.JSONDecodeError as err:
        return dict(found, problem="It is not valid JSON: line %d, column %d." % (err.lineno, err.colno))
    except (ValueError, RecursionError):
        return dict(found, problem="It is not valid JSON.")
    if not isinstance(data, dict):
        return dict(found, problem="It must hold one JSON object, in { }.")
    return dict(found, data=data)


def put(data):
    """Writes the whole file in one step. A link to a file elsewhere stays a link."""
    target = os.path.realpath(path())
    os.makedirs(os.path.dirname(target), mode=0o700, exist_ok=True)
    text = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    if len(text.encode("utf-8")) > LIMIT:
        raise HostError("bad-message", "The settings are over 64 KB.")
    handle, temp = tempfile.mkstemp(dir=os.path.dirname(target), prefix=".settings-")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(temp, target)
    finally:
        if os.path.exists(temp):
            os.remove(temp)


def well_typed(key, value):
    if key in TEXTS:
        return isinstance(value, str)
    if key in SWITCHES:
        return isinstance(value, bool)
    return key in MAPS and isinstance(value, dict) and all(isinstance(v, str) for v in value.values())


def settings_read(msg):
    check_caller(msg, "settings_read")
    return read()


def settings_write(msg):
    """Sets the keys in `values`, keeping every other key. A key this helper does not know comes from a newer extension: it is
    left out and named in `skipped`. Nothing is written when the file changed since `rev` or has a problem."""
    check_caller(msg, "settings_write")
    values = msg.get("values")
    known = (*TEXTS, *SWITCHES, *MAPS)
    if not isinstance(values, dict) or not all(well_typed(key, value) for key, value in values.items() if key in known):
        raise HostError("bad-message", "values must hold settings of the right types.")
    now = read()
    if now["problem"] or msg.get("rev") != now["rev"]:
        return dict(now, written=False)
    skipped = sorted(str(key)[:100] for key in values if key not in known)[:20]
    kept = {key: value for key, value in values.items() if key in known}
    if kept or not skipped:
        put(dict(now["data"], **kept))
    return dict(read(), written=True, **({"skipped": skipped} if skipped else {}))


def opener():
    if sys.platform == "darwin":
        return ["/usr/bin/open", "-t"]      # the default text editor, whatever opens .json files
    found = shutil.which("xdg-open")
    return [found] if found else None


def settings_open(msg):
    """Opens the settings file, and no other, in the default editor."""
    check_caller(msg, "settings_open")
    if not read()["exists"]:
        put({})
    command = opener()
    if not command:
        raise HostError("host-error", "No program to open files was found. Open %s yourself." % SHOWN)
    try:
        subprocess.Popen(command + [path()], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError as err:
        raise HostError("host-error", "The file could not be opened (%s)." % type(err).__name__)
    return {}


OPS = {"settings_read": settings_read, "settings_write": settings_write, "settings_open": settings_open}
CALLERS = {name: ("extension",) for name in OPS}
