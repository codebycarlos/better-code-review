"""The helper's get_part request: one named part of a saved review, for the summary, what was checked, the review details and
the walkthrough.

A part is a small dict the extension's ui/ modules draw (ui/summary.js, ui/checked.js, ui/details.js, ui/walkthrough.js).
Nothing here writes a file, calls GitHub or reads the diff, and every string is cut to a length, because review text is
untrusted. Nothing here makes up content either: a list the review does not hold is sent empty.

Paging: a part has a head (everything but its longest list) and one list of rows. The reply's `data` holds the head and the
first rows on page one, and only the next rows on later pages; `next` is the offset of the next page, null on the last. The
caller joins the pages by adding each page's `rows_key` list to the first page's. A page stays under 600 000 bytes
(REVIEW_EXT_PAGE_BYTES changes it for tests), since Chrome refuses a reply over 1 MB.
"""
import json

from ops import HostError, SHA, read_report, review_id_of, review_path
from ops.reviews import page_bytes

CALLERS = {"get_part": ("github", "extension")}
PARTS = ("summary", "checked", "details", "walkthrough", "tab")
DECISIONS = {"request changes": "Request changes", "request_changes": "Request changes", "changes_requested": "Request changes",
             "comment": "Comment", "approve": "Approve", "approved": "Approve"}
TIERS = ("blocks", "fix", "nitpick", "question")
STATUS = {"ok": "ok", "violated": "broken", "broken": "broken", "n/a": "n/a", "not-applicable": "n/a", "automatic": "automatic"}
TOOL_STATUS = ("ran", "skipped", "failed")
LISTS = 60                                          # most entries of any short list
SECONDS_KEYS = ("seconds", "elapsed_seconds", "duration_seconds")
TOKEN_KEYS = ("input", "output", "cached", "total")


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


def decision_of(report):
    verdict = mapping(report.get("verdict"))
    raw = verdict.get("decision")
    if not raw:
        raw = verdict.get("recommendation")
    return DECISIONS.get(str(raw or "").strip().lower(), "")


def summary_text(report):
    """The words of the pending review's text (the summary of the review): the summary's own text, else the verdict's reason."""
    given = mapping(report.get("summary")).get("text")
    reason = mapping(report.get("verdict")).get("reason")
    for one in (given, reason):
        if text(one, 4000):
            return text(one, 4000)
    return ""


def summary_part(report):
    findings = dicts(report.get("findings"))
    counts = mapping(mapping(report.get("verdict")).get("counts"))
    by_tier = {}
    for tier in TIERS:
        given = whole(counts.get(tier))
        by_tier[tier] = given if given is not None else sum(1 for f in findings if f.get("tier") == tier)
    severities = {}
    for f in findings:
        name = text(f.get("severity"), 40) or "Unrated"
        severities[name] = severities.get(name, 0) + 1
    meta, pr = mapping(report.get("meta")), mapping(report.get("pr"))
    head = str(meta.get("head_sha") or pr.get("head_sha") or "")
    return {"decision": decision_of(report), "text": summary_text(report), "total": len(findings), "tiers": by_tier,
            "severities": severities, "head_sha": head if SHA.fullmatch(head) else "",
            "title": text(meta.get("title") or pr.get("title"), 300), "created_at": text(report.get("created_at"), 40)}, None, []


def rule_rows(ledger):
    rows = []
    for section in dicts(ledger.get("files")):
        for rule in dicts(section.get("rules")):
            rows.append({"section": text(section.get("title") or section.get("file"), 200), "number": text(rule.get("number") or rule.get("legacy_id"), 20),
                         "title": text(rule.get("title"), 300), "status": STATUS.get(str(rule.get("status")), "ok"),
                         "finding": text(rule.get("finding"), 60), "summary": text(rule.get("summary"), 300)})
    return rows


def tool_row(tool):
    status = str(tool.get("status") or "")
    return {"name": text(tool.get("name"), 120), "tier": text(tool.get("tier"), 40), "status": status if status in TOOL_STATUS else "ran",
            "reason": text(tool.get("reason"), 300)}


def checked_part(report):
    ledger = report.get("ledger") if isinstance(report.get("ledger"), dict) else None
    coverage, ran = mapping(report.get("coverage")), mapping(report.get("ran"))
    files = dicts(coverage.get("files"))
    total = whole(coverage.get("total"))
    unread = sum(1 for f in files if not f.get("read"))
    head = {"conventions": None, "conventions_state": mapping(mapping(report.get("shared")).get("conventions")).get("state", ""),
            "files_total": total or len(files), "files_read": total - unread if total else len(files) - unread,
            "tools": [tool_row(t) for t in dicts(coverage.get("tools"))[:LISTS]],
            "files_not_read": [{"path": text(f.get("path"), 300), "reason": text(f.get("reason_not_read"), 300)} for f in files if not f.get("read")][:LISTS],
            "checks_not_run": [{"type": text(n.get("type"), 60), "reason": text(n.get("reason"), 300)} for n in dicts(ran.get("not_run"))][:LISTS],
            "left_out": [{"subject": text(d.get("subject"), 300), "reason": text(d.get("reason"), 300), "category": text(d.get("category"), 40)}
                         for d in dicts(report.get("declined"))][:LISTS],
            "notes": [text(w, 300) for w in strings(report.get("warnings"))][:LISTS]}
    rows = []
    if ledger:
        head["conventions"] = {"ran": ledger.get("ran") is not False, "rules": whole(ledger.get("rules")), "ok": whole(ledger.get("ok")),
                               "broken": whole(ledger.get("violated")), "not_applicable": whole(ledger.get("not_applicable"))}
        rows = rule_rows(ledger)
    return head, "rules", rows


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


def tokens_of(source):
    raw = source.get("tokens")
    if isinstance(raw, dict):
        found = {k: whole(raw.get(k)) for k in TOKEN_KEYS if whole(raw.get(k)) is not None}
        return found or None
    return {"total": whole(raw)} if whole(raw) is not None else None


def seconds_of(source):
    for key in SECONDS_KEYS:
        if whole(source.get(key)) is not None:
            return whole(source.get(key))
    return None


def facts_of(*sources):
    """Token and time figures when the review holds them: the first source that has each."""
    tokens, seconds = None, None
    for source in sources:
        source = mapping(source)
        tokens = tokens or tokens_of(source)
        seconds = seconds if seconds is not None else seconds_of(source)
    return tokens, seconds


def pass_rows(ran):
    rows = {}
    for group in ran.get("passes") or []:
        for one in dicts(group):
            kind = text(one.get("type"), 60)
            row = rows.setdefault(kind, {"type": kind, "times": 0, "usable": 0, "files": 0, "kept": 0, "removed": 0})
            row["times"] += 1
            row["usable"] += 1 if one.get("status") == "usable" else 0
            for key in ("files", "kept", "removed"):
                row[key] += whole(one.get(key)) or 0
    return list(rows.values())[:LISTS]


def details_part(report):
    summary, ran = mapping(report.get("summary")), mapping(report.get("ran"))
    tokens, seconds = facts_of(summary, ran, report.get("delivery"))
    return {"pipeline": text(mapping(ran.get("pipeline")).get("name"), 60), "readers": whole(summary.get("reviewers")),
            "agents": whole(summary.get("agents")), "kept": whole(summary.get("kept")), "parts": whole(ran.get("parts")),
            "passes": pass_rows(ran),
            "not_run": [{"type": text(n.get("type"), 60), "reason": text(n.get("reason"), 300)} for n in dicts(ran.get("not_run"))][:LISTS],
            "removed": [{"item": text(r.get("item"), 200), "reason": text(r.get("reason"), 300)} for r in dicts(summary.get("removed"))][:LISTS],
            "tokens": tokens, "seconds": seconds}, None, []


READ_ADVICE = ("read", "skim", "skip")
STEPS_MAX = 12                                      # most reading steps and chapters shown
CRITERIA_WORDS = {"met": "Met", "partly": "Partly", "missing": "Not found", "not found": "Not found", "unconfirmed": "Unconfirmed"}
CRITERIA_FILES = 10
UNTESTED_MAX = 200


def one_line(value, limit):
    return " ".join(text(value, limit * 2).split())[:limit]


def story_text(report):
    """What the change does, short: the writer's `does` text, else what the ticket asked. A part is {"text"} in the review."""
    story = mapping(report.get("story"))
    for name in ("does", "asks"):
        found = one_line(mapping(story.get(name)).get("text"), 600)
        if found:
            return found
    return ""


def advice_of(row):
    given = row.get("advice")
    return given if given in READ_ADVICE else ""


def reading_rows(report):
    """The files to read, in order. The `reading` field (one row per file, with read, skim or skip) when the review has it,
    else the explainer's steps, each tied to the first file it quotes. `kind` says which: file or step."""
    given = [r for r in dicts(report.get("reading")) if text(r.get("path"), 300)]
    if given:
        return [{"kind": "file", "path": text(r.get("path"), 300), "title": one_line(r.get("title"), 120),
                 "text": one_line(r.get("text") or r.get("reason"), 300), "advice": advice_of(r)} for r in given][:STEPS_MAX * 5]
    steps = dicts(mapping(report.get("walkthrough")).get("steps"))
    rows = []
    for step in steps[:STEPS_MAX]:
        refs = dicts(step.get("refs"))
        path = text(refs[0].get("path"), 300) if refs else ""
        rows.append({"kind": "step", "path": path, "title": one_line(step.get("title"), 120), "text": one_line(step.get("text"), 300), "advice": ""})
    return rows


def chapter_rows(report):
    """Chapters: the review's own topics when it has them, else one per commit (its headline and the first line of its body).
    A topic carries the group's `id` (the one a finding names in `group`), why it sits where it does and the reading advice,
    each empty when the review holds none."""
    own = [c for c in dicts(report.get("chapters")) if text(c.get("title"), 200)]
    if own:
        return [{"kind": "topic", "id": text(c.get("id"), 120), "title": one_line(c.get("title"), 200), "text": one_line(c.get("summary"), 400),
                 "why": one_line(c.get("why"), 300), "advice": advice_of(c), "sha": "",
                 "files": [text(f, 300) for f in strings(c.get("files"))][:LISTS]} for c in own[:STEPS_MAX]]
    rows = []
    for c in dicts(report.get("commits"))[:STEPS_MAX * 5]:
        sha = text(c.get("sha"), 40)
        body = text(c.get("body"), 2000).split("\n\n")[0]
        short = sha[:7] if SHA.fullmatch(sha) else ""
        rows.append({"kind": "commit", "id": "", "title": one_line(c.get("headline"), 200), "text": one_line(body, 400), "why": "", "advice": "",
                     "sha": short, "files": [text(f, 300) for f in strings(c.get("files"))][:LISTS]})
    return [r for r in rows if r["title"]]


def path_of(where):
    """The file of a `path` or `path:line` text."""
    place = text(where, 320)
    name, colon, tail = place.rpartition(":")
    has_line = bool(colon) and tail.isdigit()
    return (name if has_line else place)[:300]


def criterion_row(given):
    """One ticket criterion: {text, status, reason, files, finding}. The status is one of CRITERIA_WORDS' words or empty."""
    status = CRITERIA_WORDS.get(str(given.get("status") or "").strip().lower(), "")
    files = [text(f, 300) for f in strings(given.get("files"))]
    if not files:
        files = [f for f in [path_of(given.get("where"))] if f]
    return {"text": one_line(given.get("text"), 400), "status": status, "reason": one_line(given.get("reason") or given.get("note"), 300),
            "files": files[:CRITERIA_FILES], "finding": text(given.get("finding"), 120)}


def criteria_rows(report):
    """The ticket's criteria and whether the change meets each. A review keeps them in `story.criteria`; an older shape kept
    them at the top of the file."""
    saved = dicts(mapping(report.get("story")).get("criteria"))
    if not saved:
        saved = dicts(report.get("criteria"))
    return [criterion_row(c) for c in saved if text(c.get("text"), 400)][:LISTS]


def detailed_of(report):
    """What the Detailed walkthrough feature adds: before and after rows on chapters, and the ticket criteria. None when the review has neither."""
    rows = []
    for c in dicts(report.get("chapters")):
        before, after = one_line(c.get("before"), 300), one_line(c.get("after"), 300)
        if before or after:
            line = whole(c.get("line"))
            rows.append({"file": text(c.get("file"), 300), "line": line if line else 0, "kind": one_line(c.get("kind"), 40), "before": before, "after": after})
    criteria = criteria_rows(report)
    nothing = not rows and not criteria
    if nothing:
        return None
    return {"changes": rows[:LISTS], "criteria": criteria}


def change_rows(report):
    """What users will see differently, from `story.changes`: [{what, before, after}]."""
    rows = []
    for c in dicts(mapping(report.get("story")).get("changes")):
        row = {"what": one_line(c.get("what"), 200), "before": one_line(c.get("before"), 300), "after": one_line(c.get("after"), 300)}
        if any(row.values()):
            rows.append(row)
    return rows[:LISTS]


def own_or_walkthrough(report, key):
    """A value the review keeps at its top or, as build-report.py saves it today, inside its walkthrough."""
    top = report.get(key)
    return top if top else mapping(report.get("walkthrough")).get(key)


def surprise_rows(report):
    """What the explainer did not expect: [{text, path, line}], the place being the first one it quotes."""
    rows = []
    for one in dicts(own_or_walkthrough(report, "surprises")):
        refs = dicts(one.get("refs"))
        first = refs[0] if refs else {}
        row = {"text": one_line(one.get("text"), 400), "path": text(first.get("path"), 300), "line": whole(first.get("line")) or 0}
        if row["text"]:
            rows.append(row)
    return rows[:LISTS]


def untested_paths(report):
    """The changed code files no touched test names (`tests.untested`)."""
    tests = mapping(own_or_walkthrough(report, "tests"))
    return [text(p, 300) for p in strings(tests.get("untested")) if text(p, 300)][:UNTESTED_MAX]


def declined_rows(report):
    """What the reviewers looked at and set aside, so the page can say what was not checked."""
    return [{"subject": text(d.get("subject"), 300), "reason": text(d.get("reason"), 300), "category": text(d.get("category"), 40)}
            for d in dicts(report.get("declined"))][:LISTS]


def unplaced_rows(report):
    """The findings that name no file. They have no place in the diff, so they are listed here."""
    rows = []
    for f in dicts(report.get("findings")):
        skip = bool(text(f.get("path"), 300)) or not f.get("id")
        if skip:
            continue
        rows.append({"id": text(str(f.get("id")), 120), "tier": text(f.get("tier"), 40), "severity": text(f.get("severity"), 40),
                     "kind": text(f.get("kind"), 40), "ticket_status": text(f.get("ticket_status"), 40),
                     "headline": one_line(f.get("headline") or f.get("summary"), 300)})
    return rows[:LISTS]


def walk_file_rows(report):
    """One row per changed file as the explainer described it: {path, role, note, status, added, removed}. The role is the
    explainer's one word for what the file is (Logic, Tests, Setup, ...)."""
    rows = []
    for f in dicts(mapping(report.get("walkthrough")).get("files")):
        path = text(f.get("path"), 300)
        if path:
            rows.append({"path": path, "role": one_line(f.get("role"), 60), "note": one_line(f.get("note"), 300), "status": one_line(f.get("status"), 20),
                         "added": whole(f.get("added")) or 0, "removed": whole(f.get("removed")) or 0})
    return rows


def sha_text(value):
    found = str(value or "")
    return found if SHA.fullmatch(found) else ""


def walkthrough_part(report):
    """The walkthrough, for the Conversation tab and the review bar. Its rows are the changed files with their roles."""
    meta = mapping(report.get("meta"))
    data = {"story": story_text(report), "reading": reading_rows(report), "chapters": chapter_rows(report), "detailed": detailed_of(report),
            "changes": change_rows(report), "surprises": surprise_rows(report), "untested": untested_paths(report),
            "declined": declined_rows(report), "unplaced": unplaced_rows(report),
            "head_sha": sha_text(meta.get("head_sha")), "base_sha": sha_text(meta.get("base_sha"))}
    return data, "files", walk_file_rows(report)


BUILDERS = {"summary": summary_part, "checked": checked_part, "details": details_part, "walkthrough": walkthrough_part, "tab": tab_part}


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
    head, rows_key, rows = BUILDERS[part](report)
    if offset > len(rows):
        raise HostError("bad-message", "offset is past the last row")
    room = page_bytes() - (len(json.dumps(head)) if offset == 0 else 0) - 2000
    page, stop = page_of(rows, offset, room)
    data = dict(head) if offset == 0 else {}
    if rows_key:
        data[rows_key] = page
    sha = str(mapping(report.get("meta")).get("head_sha") or "")
    key = str(report.get("review_key") or review_id_of(path))[:120]
    return {"review": {"id": review_id_of(path), "key": key, "head_sha": sha if SHA.fullmatch(sha) else ""}, "part": part, "data": data,
            "rows_key": rows_key, "next": stop if stop < len(rows) else None, "total": len(rows)}


OPS = {"get_part": get_part}
