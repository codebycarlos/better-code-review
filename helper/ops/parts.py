"""The helper's get_part request: the review file's own checks, conventions and files, for the Checks tab.

Nothing here writes a file, calls GitHub or reads the diff, and every string is cut to a length, because review text is
untrusted. Nothing here makes up content either: a list the review does not hold is sent empty.

Paging: `data` holds the head and the first rows on page one, and only the next rows on later pages; `next` is the offset of
the next page, null on the last. A page stays under the size in reviews.page_bytes, since Chrome refuses a reply over 1 MB.
"""
import json

from ops import HostError, SHA, read_report, review_id_of, review_path
from ops.reviews import page_bytes

CALLERS = {"get_part": ("github", "extension")}
PARTS = ("tab",)
LISTS = 60                                          # most entries of any short list


def allowed(msg, op):
    caller = msg.get("caller") if isinstance(msg, dict) else None
    if caller not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def text(value, limit):
    return value.strip()[:limit] if isinstance(value, str) else ""


def whole(value):
    """A whole number of zero or more, else None (a bool is not a number here)."""
    if isinstance(value, bool):
        return None
    is_count = isinstance(value, int) and value >= 0
    return value if is_count else None


def dicts(value):
    rows = value if isinstance(value, list) else []
    return [row for row in rows if isinstance(row, dict)]


def strings(value):
    rows = value if isinstance(value, list) else []
    return [row for row in rows if isinstance(row, str)]


def mapping(value):
    return value if isinstance(value, dict) else {}


def tab_part(report):
    """What the Checks tab draws: the review file's own checks, conventions and files, names as the reviewer wrote them."""
    shared = mapping(report.get("shared"))
    titles = {str(f.get("id")): text(f.get("title") or f.get("path"), 200) or "Comment" for f in dicts(shared.get("findings"))}
    checks = [{"name": text(c.get("name"), 60), "state": text(c.get("state"), 10), "note": text(c.get("note"), 300),
               "titles": [titles[i] for i in strings(c.get("findings")) if i in titles][:LISTS]} for c in dicts(shared.get("checks"))]
    conventions, files = mapping(shared.get("conventions")), mapping(shared.get("files"))
    head = {"conventions": {"state": text(conventions.get("state"), 20), "note": text(conventions.get("note"), 300)} if conventions else None,
            "files": {"total": whole(files.get("total")),
                      "not_read": [{"path": text(f.get("path"), 300)} for f in dicts(files.get("not_read"))][:LISTS]}}
    return head, "checks", checks


def offset_of(msg):
    offset = msg.get("offset", 0)
    if isinstance(offset, bool):
        raise HostError("bad-message", "offset must be a whole number from 0")
    is_offset = isinstance(offset, int) and offset >= 0
    if not is_offset:
        raise HostError("bad-message", "offset must be a whole number from 0")
    return offset


def page_of(rows, offset, room):
    """(the rows that fit in room bytes from offset, the offset after them). A page holds at least one row."""
    page, size, i = [], 0, offset
    while i < len(rows):
        cost = len(json.dumps(rows[i])) + 1
        over = size + cost > room
        if over:
            if page:
                break
        page.append(rows[i])
        size += cost
        i += 1
    return page, i


def get_part(msg):
    """One part of a review, one page of it. Reply: review {id, key, head_sha}, part, data, rows_key, next, total."""
    allowed(msg, "get_part")
    part = msg.get("part")
    if part not in PARTS:
        raise HostError("bad-message", "part must be one of: " + ", ".join(PARTS))
    offset = offset_of(msg)
    path = review_path(msg.get("review_id"))
    report = read_report(path)
    head, rows_key, rows = tab_part(report)
    if offset > len(rows):
        raise HostError("bad-message", "offset is past the last row")
    room = page_bytes() - (len(json.dumps(head)) if offset == 0 else 0) - 2000
    page, stop = page_of(rows, offset, room)
    data = dict(head) if offset == 0 else {}
    data[rows_key] = page
    sha = str(mapping(report.get("meta")).get("head_sha") or "")
    key = str(report.get("review_key") or review_id_of(path))[:120]
    return {"review": {"id": review_id_of(path), "key": key, "head_sha": sha if SHA.fullmatch(sha) else ""}, "part": part, "data": data,
            "rows_key": rows_key, "next": stop if stop < len(rows) else None, "total": len(rows)}


OPS = {"get_part": get_part}
