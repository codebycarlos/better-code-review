"""review_status: what is running for a pull request, how the last run ended, and the review to show."""
import calendar
import os
import time

from ops import HostError, read_report, review_path, review_store, safe_text, start

CALLERS = {"review_status": ("github", "extension")}
QUIET_DEAD_SECONDS = 2 * 60 * 60


def seconds(stamp):
    try:
        return calendar.timegm(time.strptime(str(stamp)[:19], "%Y-%m-%dT%H:%M:%S"))
    except ValueError:
        return 0


def load(row):
    try:
        return read_report(review_path(row["id"]))["shared"]
    except HostError:
        return {}


def quiet(name):
    try:
        return max(0, int(time.time() - os.path.getmtime(os.path.join(str(review_store().reviews_folder()), name + ".json"))))
    except OSError:
        return 0


def running_reply(started_at, data, name, can_stop=False):
    progress = data.get("progress") or {}
    return {"stage": progress.get("text", ""), "stage_key": "", "done": progress.get("done"), "of": progress.get("total"),
            "started_at": started_at, "elapsed_seconds": max(0, int(time.time() - seconds(started_at))), "quiet_seconds": quiet(name),
            "message": data.get("message", ""), "can_stop": can_stop}


def ended(state, headline, reason="", at="", started="", answer=""):
    return {"state": state, "headline": headline, "reason": reason, "not_added": 0, "checks": [], "log_tail": [],
            "started_at": started, "finished_at": at, "answer": answer}


def comments_of(data):
    """What adding the comments came to, from the review's own findings, else None."""
    results = [f["comment"] for f in data.get("findings") or [] if f.get("comment")]
    if not results:
        return None
    count = [c["result"] for c in results].count
    added, failed = count("added"), count("not_added")
    why = next((c.get("why") or "" for c in results if c["result"] == "not_added"), "")
    return {"state": "partial" if failed else "done", "reason": why, "added": added,
            "skipped": count("already_there"), "failed": failed, "total": added + failed}


def own_fault(record, unreadable):
    """Why the file the run was told to write was left out of its pull request's reviews, or ""."""
    file = record["name"] + ".json"
    listed = next(("%s: %s" % (file, u["reason"]) for u in unreadable if u["file"] == file), "")
    path = os.path.join(str(review_store().reviews_folder()), file)
    if listed or not os.path.isfile(path):
        return listed
    try:
        saved = review_store().load(path)["pr"]
    except review_store().ReviewError as err:
        return "%s: %s" % (file, err)
    owner, repo, pr = review_store().URL.match(saved).groups()
    ours = "%s/%s/%d" % (record.get("owner"), record.get("repo"), record.get("pr", 0))
    return "" if ("%s/%s/%d" % (owner, repo, int(pr))).lower() == ours.lower() else "%s: it names another pull request" % file


def run_state(stem, rows, unreadable=()):
    """(running, last): what is running for a pull request and how the newest run ended. `rows` are its reviews, newest first."""
    record = start.read_record(stem)
    running = last = None
    newest = load(rows[0]) if rows else {}
    if record and start.alive(record):
        data = next((load(r) for r in rows if r["id"] == record["name"]), {})
        running = running_reply(record["started_at"], data, record["name"], can_stop=True)
    elif record and (not rows or rows[0]["id"] == record["name"] or seconds(record["started_at"]) >= seconds(rows[0]["created_at"])):
        own = next((load(r) for r in rows if r["id"] == record["name"]), None)
        fault = "" if own is not None else own_fault(record, unreadable)
        at, begun = record.get("finished_at", ""), record.get("started_at", "")
        answer = safe_text(record.get("answer", ""))
        if record.get("state") in ("cancelled", "stopping"):
            last = ended("cancelled", "AI review cancelled", at=at, started=begun)
        elif record.get("state") == "timeout":
            last = ended("failed", "The AI review failed", "It ran for 45 minutes and was stopped.", at, begun, answer)
        elif fault:
            last = ended("unreadable", "The review could not be read", fault, at, begun, answer)
        elif own and own.get("state") == "stopped":
            last = ended("stopped", "Stopped", own.get("message", ""), at, begun, answer)
        elif own and own.get("state") == "failed":
            last = ended("failed", "The AI review failed", own.get("message", ""), at, begun, answer)
        elif own and own.get("state") == "running":
            last = ended("failed", "The AI review ended early", "", at, begun, answer)
        elif own is None and record.get("exit_code") == 0:
            last = ended("no_review", "The AI review finished, but saved no review, so no comments were added.", "", at, begun, answer)
        elif own is None:
            last = ended("failed", "The AI review failed", answer.strip().splitlines()[-1][:200] if answer.strip() else "", at, begun, answer)
    if running is None and last is None and newest:
        name = rows[0]["id"]
        if newest.get("state") == "running":
            if quiet(name) > QUIET_DEAD_SECONDS:
                last = ended("failed", "The AI review ended without saying why", at=newest["created_at"])
            else:
                running = running_reply(newest["created_at"], newest, name)
        elif newest.get("state") == "stopped":
            last = ended("stopped", "Stopped", newest.get("message", ""), at=newest["created_at"])
        elif newest.get("state") == "failed":
            last = ended("failed", "The AI review failed", newest.get("message", ""), at=newest["created_at"])
    return running, last


def review_status(msg):
    if not isinstance(msg, dict) or msg.get("caller") not in CALLERS["review_status"]:
        raise HostError("not-allowed", "review_status is not open to this caller.")
    owner, repo, pr, stem = start.target(msg)
    unreadable = []
    rows = review_store().list_reviews("%s/%s" % (owner, repo), pr, unreadable=unreadable)
    running, last = run_state(stem, rows, unreadable)
    done = [r for r in rows if r["state"] == "done"]
    review = comments = None
    if done:
        head = str(msg.get("head") or "")
        row, same = review_store().pick_review(done, head)
        data = load(row)
        skipped = [c for c in data.get("checks") or [] if c["state"] == "failed"]
        review = {"id": row["id"], "head_sha": row["head_sha"], "created_at": row["created_at"], "findings": row["findings"],
                  "matches_head": same if head else None, "decision": row["verdict"], "rules": (data.get("conventions") or {}).get("count"),
                  "message": data.get("message") or ""}
        comments = comments_of(data)
        if skipped and last is None and running is None:
            last = ended("partial", "Reviewed, but this check did not run", ", ".join(c["name"] for c in skipped)[:200], at=row["created_at"])
    state = start.commands()[0]
    return {"running": running, "last": last, "review": review, "comments": comments, "unreadable": unreadable, "commands": state,
            "limits": {"running": start.running_count(), "max": start.MAX_AT_ONCE}}


OPS = {"review_status": review_status}
