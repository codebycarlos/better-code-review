"""One read-only request for GitHub's Checks tab: pr_checks (the pull request's checks, sorted, with the red ones that were
already red on the base branch). The extension labels GitHub's own rows with it and draws no list of its own.

It reads GitHub through `gh` and nothing else: no git, no model, no write. Chrome starts the helper afresh for each message, so the
60-second cache is a small file in <state folder>/extension/cache, not memory. A gh that is missing, signed out or offline is a normal
reply with `unavailable` set, never an error (the page then gets no labels).

    pr_checks {owner, repo, pr}
        base         the pull request's base branch
        checks       [{name, workflow, state, link, inherited, note}] failed first, then cancelled, pending, passed, skipped
                     state is failed, cancelled, pending, passed or skipped
                     inherited is true when the same check also failed in the base branch's last build, false when it passed there,
                     null when that could not be told; note says which in plain words (only on a failed check)
        counts       {total, failed, cancelled, pending, passed, skipped, inherited}
        unavailable  why gh could not be read, or ""
        cached       true when the answer is under a minute old

Who may call it (the CALLERS table): a GitHub tab (`caller` "github") and the extension's own pages (`caller` "extension").
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

from ops import SHA, HostError
from ops import start

CALLERS = {"pr_checks": ("github", "extension")}
TIMEOUT = 20
TTL = 60
CHECKS_MAX = 150
RUNS_LOOKED_AT = 40
JOBS_READ = 4
BRANCH = re.compile(r"^[A-Za-z0-9._/@+#-]{1,255}$")
LINK = re.compile(r"^https://github\.com/[^\s]{1,400}$")
ORDER = ("failed", "cancelled", "pending", "passed", "skipped")
BUCKET = {"fail": "failed", "cancel": "cancelled", "pending": "pending", "pass": "passed", "skipping": "skipped"}
BY_STATE = {"FAILURE": "failed", "ERROR": "failed", "TIMED_OUT": "failed", "STARTUP_FAILURE": "failed", "PENDING": "pending", "QUEUED": "pending",
            "IN_PROGRESS": "pending", "WAITING": "pending", "CANCELLED": "cancelled", "SKIPPED": "skipped", "NEUTRAL": "skipped", "STALE": "skipped"}
RED = ("failure", "timed_out", "startup_failure")


def allowed(msg, op):
    caller = msg.get("caller") if isinstance(msg, dict) else None
    if caller not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def run_gh(args):
    """(stdout, first line of stderr, exit code). Raises RuntimeError when gh cannot start at all."""
    path = start.search_path()
    exe = shutil.which("gh", path=path)
    if not exe:
        raise RuntimeError("gh is not installed")
    try:
        done = subprocess.run([exe] + args, capture_output=True, text=True, timeout=TIMEOUT, stdin=subprocess.DEVNULL, env=dict(os.environ, PATH=path))
    except (OSError, subprocess.SubprocessError) as err:
        raise RuntimeError("gh did not answer: %s" % type(err).__name__)
    line = (done.stderr.strip().splitlines() or [""])[0]
    return done.stdout, line[:160], done.returncode


def gh_json(args):
    out, line, code = run_gh(args)
    if code != 0:
        raise RuntimeError(line or "gh failed")
    try:
        return json.loads(out)
    except ValueError:
        raise RuntimeError(line or "gh gave no readable answer")



def cache_file(name, key):
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:24]
    return Path(start.folder()) / "cache" / ("%s-%s.json" % (name, digest))


def cache_read(name, key, ttl=None):
    limit = TTL if ttl is None else ttl
    try:
        data = json.loads(cache_file(name, key).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    stamp, reply = data.get("at"), data.get("reply")
    if not isinstance(stamp, (int, float)):
        return None
    in_time = 0 <= time.time() - stamp < limit
    usable = isinstance(reply, dict) and in_time
    return reply if usable else None


def cache_write(name, key, reply):
    path = cache_file(name, key)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = str(path) + ".tmp"
        with open(tmp, "w", encoding="utf-8") as handle:
            json.dump({"at": time.time(), "reply": reply}, handle)
        os.replace(tmp, path)
    except OSError:
        pass


def cached(name, key, make, ttl=None):
    """The kept answer when it is fresh (marked cached), else make() kept for next time. An answer that is unavailable is not kept."""
    hit = cache_read(name, key, ttl)
    if hit is not None:
        return dict(hit, cached=True)
    reply = make()
    if not reply.get("unavailable"):
        cache_write(name, key, reply)
    return dict(reply, cached=False)



def branch_of(value):
    text = value.strip() if isinstance(value, str) else ""
    fits = BRANCH.fullmatch(text) is not None
    dashed = text.startswith("-")
    safe = fits and not dashed
    return text if safe else ""


def words(value, limit):
    return " ".join(value.split())[:limit] if isinstance(value, str) else ""


def link_of(value):
    fits = LINK.fullmatch(value) is not None if isinstance(value, str) else False
    return value if fits else ""


def dicts(value):
    return [row for row in value if isinstance(row, dict)] if isinstance(value, list) else []


def target_of(msg):
    owner, repo, pr, _ = start.target(msg)
    return "%s/%s" % (owner, repo), str(pr)



def check_row(raw):
    state = BUCKET.get(str(raw.get("bucket") or "").lower())
    if state is None:
        state = BY_STATE.get(str(raw.get("state") or "").upper(), "passed")
    return {"name": words(raw.get("name"), 200), "workflow": words(raw.get("workflow"), 200), "state": state, "link": link_of(raw.get("link")), "inherited": None, "note": ""}


def last_builds(slug, base):
    """{workflow name: the newest finished build of it on the base branch}, from gh run list."""
    runs = gh_json(["run", "list", "--repo", slug, "--branch", base, "--limit", str(RUNS_LOOKED_AT), "--json", "name,workflowName,conclusion,status,databaseId"])
    found = {}
    for run in dicts(runs):
        if str(run.get("status")) != "completed":
            continue
        name = words(run.get("workflowName") or run.get("name"), 200)
        if name not in found:
            found[name] = run
    found.pop("", None)
    return found


def jobs_of(slug, run_id):
    """{job name: conclusion} of one build of the base branch."""
    data = gh_json(["run", "view", str(int(run_id)), "--repo", slug, "--json", "jobs"])
    rows = dicts(data.get("jobs")) if isinstance(data, dict) else []
    return {words(j.get("name"), 200): str(j.get("conclusion") or "") for j in rows}


def judge(row, build, jobs, base):
    """Sets inherited and note on one failed row, given the base branch's last build of its workflow and that build's jobs (None: unread)."""
    flow = row["workflow"]
    conclusion = str(build.get("conclusion") or "")
    if conclusion == "success":
        row.update(inherited=False, note="It passed on %s in its last build, so this pull request probably broke it." % base)
        return
    if conclusion not in RED:
        row["note"] = "The last build of %s on %s ended as %s, so there is nothing to compare." % (flow, base, conclusion or "unfinished")
        return
    if jobs is None:
        row["note"] = "%s failed on %s in its last build, but its jobs could not be read." % (flow, base)
        return
    seen = jobs.get(row["name"])
    if seen is None:
        row["note"] = "%s failed on %s in its last build, but this check is not in it." % (flow, base)
    elif seen in RED:
        row.update(inherited=True, note="It also failed on %s in its last build, so this pull request probably did not cause it." % base)
    else:
        row.update(inherited=False, note="It passed on %s in its last build, so this pull request probably broke it." % base)


def open_jobs(slug, run_id, opened):
    """The jobs of a build, read once and kept in opened; at most JOBS_READ builds are opened. None when not read."""
    if run_id in opened:
        return opened[run_id]
    opened[run_id] = None
    room = len(opened) <= JOBS_READ
    readable = isinstance(run_id, int)
    if not readable:
        return None
    if not room:
        return None
    try:
        opened[run_id] = jobs_of(slug, run_id)
    except RuntimeError:
        opened[run_id] = None
    return opened[run_id]


def compare_with_base(rows, slug, base):
    """Fills inherited and note on each failed row from the base branch's last builds. Never raises: a failure leaves a note."""
    failed = [r for r in rows if r["state"] == "failed"]
    if not failed:
        return
    if not base:
        return
    try:
        builds = last_builds(slug, base)
    except RuntimeError:
        for r in failed:
            r["note"] = "Could not read the last builds of %s to compare." % base
        return
    opened = {}
    for r in failed:
        build = builds.get(r["workflow"])
        if build is None:
            r["note"] = "No recent finished build of %s on %s to compare with." % (r["workflow"] or "this check", base)
            continue
        judge(r, build, open_jobs(slug, build.get("databaseId"), opened), base)


def read_checks(slug, pr):
    out = {"base": "", "head": "", "checks": [], "counts": {}, "unavailable": ""}
    try:
        info = gh_json(["pr", "view", pr, "--repo", slug, "--json", "baseRefName,headRefOid"])
        info = info if isinstance(info, dict) else {}
        out["base"] = branch_of(info.get("baseRefName"))
        head = str(info.get("headRefOid") or "")
        out["head"] = head if SHA.fullmatch(head) else ""

        stdout, line, _ = run_gh(["pr", "checks", pr, "--repo", slug, "--json", "name,state,bucket,link,workflow"])
        try:
            raw = json.loads(stdout)
        except ValueError:
            none_yet = re.search(r"no checks reported", line, re.I) is not None
            if not none_yet:
                raise RuntimeError(line or "gh gave no readable answer")
            raw = []
        rows = [check_row(r) for r in dicts(raw)]
        rows.sort(key=lambda r: (ORDER.index(r["state"]), r["workflow"], r["name"]))
        rows = rows[:CHECKS_MAX]
        compare_with_base(rows, slug, out["base"])
        out["checks"] = rows
    except RuntimeError as err:
        out["unavailable"] = str(err)[:200]
        return out
    counts = {s: sum(1 for r in out["checks"] if r["state"] == s) for s in ORDER}
    counts.update(total=len(out["checks"]), inherited=sum(1 for r in out["checks"] if r["inherited"] is True))
    out["counts"] = counts
    return out


def pr_checks(msg):
    allowed(msg, "pr_checks")
    slug, pr = target_of(msg)
    return cached("checks", "%s#%s" % (slug, pr), lambda: read_checks(slug, pr))


OPS = {"pr_checks": pr_checks}
