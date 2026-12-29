"""The number of each comment on a pull request, so you can name one to your AI agent: "#1 - address, #2 - reword".

Kept in the shared folder, in a file of its own for each pull request, keyed by GitHub node id. A number is never given
twice: the entry of a deleted comment stays, and `next` only goes up. A file that cannot be read is an error, not a fresh start.
"""
import json
import os
import tempfile

from ops import HostError, shared


def path_of(base, key):
    return os.path.join(base, "%s+%s+%d.numbers.json" % key)


def whole(value):
    return type(value) is int and value > 0


def read(base, key):
    """(next, {node_id: number})"""
    path = path_of(base, key)
    if not os.path.lexists(path):
        return 1, {}
    with os.fdopen(shared.open_private(path, os.O_RDONLY), "rb") as f:
        raw = f.read(shared.FILE_MAX + 1)
    try:
        held = json.loads(raw.decode("utf-8"))
        following, given = held["next"], held["numbers"]
        values = list(given.values())
        if len(raw) > shared.FILE_MAX or not whole(following) or not all(whole(v) and v < following for v in values) \
                or len(set(values)) != len(values):
            raise ValueError
    except (ValueError, KeyError, TypeError, AttributeError):
        raise HostError("storage", "The comment numbers of this pull request cannot be read.")
    return following, given


def write(base, key, following, given):
    """Whether it was written: not when the file would be too big to read back."""
    path = path_of(base, key)
    shared.refuse_link(path)
    data = json.dumps({"schema": 1, "next": following, "numbers": given}).encode("utf-8")
    if len(data) > shared.FILE_MAX:
        return False
    fd, temp = tempfile.mkstemp(dir=base, prefix=".tmp-")    # 0600
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    os.replace(temp, path)
    return True


def give(key, rows):
    """Sets `number` on each row, oldest comment first for those that have none yet. Returns the next free number."""
    with shared.locked() as base:
        following, given = read(base, key)
        new = {row["node_id"]: row for row in rows if row["node_id"] not in given and shared.NODE.fullmatch(row["node_id"])}
        if new:
            order = sorted(new.values(), key=lambda row: (row.get("created_at") or "", row.get("id") or 0))
            added = {row["node_id"]: following + i for i, row in enumerate(order)}
            if write(base, key, following + len(added), {**given, **added}):
                following, given = following + len(added), {**given, **added}
    for row in rows:
        if row["node_id"] in given:
            row["number"] = given[row["node_id"]]
    return following
