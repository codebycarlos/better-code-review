"""The copy of your statuses and drafts that the extension and an AI agent (mcp.py) share: sync.push and sync.pull.

One file for each pull request, entries keyed by GitHub node id as in extension/lib/keep.ts. Each field carries when it was
written (`at`) and `by` ("you" or "agent"). The newest write of a field wins, except that a draft written without seeing the
one kept is joined to it, so no unsent words are lost. The folder is 0700, files 0600, symlinks are refused, and what is read
is checked and capped.
"""
import contextlib
import datetime
import fcntl
import json
import os
import re
import stat
import tempfile

from ops import HostError

# "note" is no longer used; it stays so that notes saved by an earlier version are not dropped from the file
FIELDS = ("status", "seen_id", "note", "draft", "request", "rewritten")
STATUSES = ("improve", "ready", "addressed")
NOTE_MAX, DRAFT_MAX, REQUEST_MAX = 4000, 65000, 2000     # request: what you said should change in a pending comment
FILE_MAX = 4 * 1024 * 1024
REPLY_MAX = 900 * 1000                       # Chrome refuses a reply over 1 MB
ENTRIES_MAX = 2000
LOG_MAX = 1024 * 1024
NODE = re.compile(r"^[A-Za-z0-9_+/=:.-]{1,120}$")
OWNER = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$")
REPO = re.compile(r"^(?!\.\.?$)[A-Za-z0-9_.][A-Za-z0-9._-]{0,99}$")
AT = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?Z$")


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def folder():
    return os.path.expanduser("~/.local/share/ai-pr-review/shared")


def where(msg):
    """(owner, repo, pr), lower case, or HostError."""
    owner, repo, pr = (str(msg.get(k, "")) for k in ("owner", "repo", "pr"))
    if not OWNER.fullmatch(owner) or not REPO.fullmatch(repo) or not re.fullmatch(r"[0-9]{1,9}", pr):
        raise HostError("bad-message", "owner, repo and pr are needed")
    return owner.lower(), repo.lower(), int(pr)


def valid(name, value):
    if name == "status":
        return value is None or value in STATUSES
    if name == "seen_id":
        return value is None or (isinstance(value, str) and re.fullmatch(r"[0-9]{1,15}", value) is not None)
    limit = {"note": NOTE_MAX, "request": REQUEST_MAX}.get(name, DRAFT_MAX)
    return isinstance(value, str) and len(value) <= limit


def refuse_link(path):
    if os.path.islink(path):
        raise HostError("storage", "A link stands where the shared copy belongs. Remove it: " + os.path.basename(path))


def open_private(path, flags):
    refuse_link(path)
    fd = os.open(path, flags | os.O_NOFOLLOW, 0o600)
    if not stat.S_ISREG(os.fstat(fd).st_mode):
        os.close(fd)
        raise HostError("storage", "The shared copy is not a plain file.")
    os.fchmod(fd, 0o600)
    return fd


@contextlib.contextmanager
def locked():
    before = os.umask(0o077)
    try:
        base = folder()
        refuse_link(base)
        os.makedirs(base, mode=0o700, exist_ok=True)
        os.chmod(base, 0o700)
        fd = open_private(os.path.join(base, ".lock"), os.O_RDWR | os.O_CREAT)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield base
        finally:
            os.close(fd)
    finally:
        os.umask(before)


def path_of(base, key):
    return os.path.join(base, "%s+%s+%d.json" % key)


def checked(entry):
    """Only the fields that are usable; anything else in the file is dropped."""
    out = {}
    for name in FIELDS:
        one = entry.get(name) if isinstance(entry, dict) else None
        if isinstance(one, dict) and valid(name, one.get("v")) and AT.fullmatch(str(one.get("at"))):
            out[name] = {"v": one.get("v"), "at": one["at"], "by": "agent" if one.get("by") == "agent" else "you"}
    return out


def read(base, key):
    path = path_of(base, key)
    if not os.path.lexists(path):
        return {}
    with os.fdopen(open_private(path, os.O_RDONLY), "rb") as f:
        raw = f.read(FILE_MAX + 1)
    try:
        if len(raw) > FILE_MAX:
            raise ValueError
        held = json.loads(raw.decode("utf-8"))["entries"]
        out = {node: checked(entry) for node, entry in list(held.items())[:ENTRIES_MAX] if NODE.fullmatch(node)}
    except (ValueError, KeyError, TypeError, AttributeError):
        raise HostError("storage", "The shared copy of this pull request cannot be read.")
    return {node: entry for node, entry in out.items() if entry}


def write(base, key, entries):
    path = path_of(base, key)
    refuse_link(path)
    data = json.dumps({"schema": 1, "entries": entries}).encode("utf-8")
    if len(data) > FILE_MAX or len(entries) > ENTRIES_MAX:
        raise HostError("storage-full", "The shared copy of this pull request is full.")
    fd, temp = tempfile.mkstemp(dir=base, prefix=".tmp-")    # 0600
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    os.replace(temp, path)


def joined(new, old):
    return new if old in new else new + "\n\n" + old


def apply(entry, name, value, at, by, was=None):
    """Puts one field into the entry, unless what is kept is newer. Returns whether the entry changed."""
    held = entry.get(name)
    if held and held["v"] == value:
        return False
    if name == "draft" and held and held["v"] and value and was != held["v"]:
        value = joined(value, held["v"])[:DRAFT_MAX]      # written without seeing the other: keep both
        at = max(at, held["at"])
    elif held and held["at"] > at:
        return False
    entry[name] = {"v": value, "at": at, "by": by}
    return True


def log(base, record):
    """What the agent changed, with the old value, so it can be put back by hand."""
    path = os.path.join(base, "agent-log.jsonl")
    refuse_link(path)
    if os.path.exists(path) and os.path.getsize(path) > LOG_MAX:
        refuse_link(path + ".1")
        os.replace(path, path + ".1")
    with os.fdopen(open_private(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT), "a", encoding="utf-8") as f:
        f.write(json.dumps(dict(record, time=now())) + "\n")


def push(msg):
    """entries: {node_id: {updated_at, fields: {name: {v, at, was}}}}. Only fields you changed are sent."""
    key, sent = where(msg), msg.get("entries")
    if not isinstance(sent, dict) or len(sent) > ENTRIES_MAX:
        raise HostError("bad-message", "entries are needed")
    with locked() as base:
        entries = read(base, key)
        for node, one in sent.items():
            fields = one.get("fields") if isinstance(one, dict) else None
            if not NODE.fullmatch(node) or not isinstance(fields, dict):
                raise HostError("bad-message", "an entry is not usable")
            entry = entries.get(node, {})
            for name, change in fields.items():
                if name not in FIELDS or not isinstance(change, dict) or not valid(name, change.get("v")):
                    raise HostError("bad-message", "a field is not usable")
                at = str(change.get("at") or one.get("updated_at") or "")
                if not AT.fullmatch(at):
                    raise HostError("bad-message", "a field needs its time")
                if len(at) == 20:
                    at = at[:-1] + ".000000Z"             # so that times compare as text
                apply(entry, name, change.get("v"), min(at, now()), "you", change.get("was"))
            if entry:
                entries[node] = entry
        write(base, key, entries)
    return {}


def pull(msg):
    """{entries: {node_id: {updated_at, fields: {name: {v, at, by}}}}, more} for one pull request."""
    key = where(msg)
    with locked() as base:
        entries = read(base, key)
    out, used, more = {}, 0, False
    for node, entry in entries.items():
        one = {"updated_at": max(f["at"] for f in entry.values()), "fields": entry}
        size = len(json.dumps(one))
        if used + size > REPLY_MAX:
            more = True
            continue
        used += size
        out[node] = one
    return {"entries": out, "more": more}


CALLERS = {"sync.push": ("github", "extension"), "sync.pull": ("github", "extension")}


def allowed(op, serve):
    def answer(msg):
        if not isinstance(msg, dict) or msg.get("caller") not in CALLERS[op]:
            raise HostError("not-allowed", "%s is not open to this caller." % op)
        return serve(msg)
    return answer


OPS = {"sync.push": allowed("sync.push", push), "sync.pull": allowed("sync.pull", pull)}
