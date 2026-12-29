"""Starting and stopping an AI review: start_review and cancel_review.

The reviewer is the `review` list of ~/.config/ai-pr-review/commands.json, run with no shell. {pr}, {file} and {since}
are replaced inside its arguments, and nothing else in it is read. With no usable list, nothing starts. A GitHub tab names the pull request only; the service worker adds the prompt.
"""
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

from ops import HostError, read_json, review_store, runner

CALLERS = {"start_review": ("github", "extension"), "cancel_review": ("github", "extension")}
MAX_AT_ONCE = 3
STOPPING_SECONDS = 30
PROMPT_MAX = 65536
PLACEHOLDER = re.compile(r"\{(pr|file|since)\}")
NAME = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$")
REPO = re.compile(r"^(?!\.\.?$)[A-Za-z0-9_.][A-Za-z0-9._-]{0,99}$")
EXTRA_PATH = ("~/.local/bin", "/opt/homebrew/bin", "/usr/local/bin")


def search_path():
    """PATH with the usual install places added. Chrome starts the helper with a short PATH."""
    have = [p for p in os.environ.get("PATH", "").split(os.pathsep) if p]
    return os.pathsep.join(have + [p for p in map(os.path.expanduser, EXTRA_PATH) if p not in have])


def commands():
    """(state, review command): state is ok, missing or broken."""
    path = os.path.expanduser("~/.config/ai-pr-review/commands.json")
    if not os.path.exists(path):
        return "missing", None
    data = read_json(path)
    if isinstance(data, dict) and "review" not in data:
        return "missing", None
    found = data.get("review") if isinstance(data, dict) else None
    if not isinstance(found, list) or not found or not all(isinstance(a, str) and "\0" not in a for a in found) or not found[0]:
        return "broken", None
    return "ok", found


def filled(command, pr, file, since):
    """The command with {pr}, {file} and {since} replaced. With no since commit, an argument holding {since} is dropped."""
    values = {"pr": pr, "file": file, "since": since}
    return [PLACEHOLDER.sub(lambda m: values[m.group(1)], arg) for arg in command if since or "{since}" not in arg]


def allowed(msg, op):
    if not isinstance(msg, dict) or msg.get("caller") not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def target(msg):
    owner, repo, pr = (str(msg.get(k, "")) for k in ("owner", "repo", "pr"))
    if not NAME.fullmatch(owner) or not REPO.fullmatch(repo) or not (pr.isascii() and pr.isdigit() and 0 < len(pr) <= 9 and int(pr)):
        raise HostError("bad-message", "owner, repo and pr are needed")
    return owner, repo, int(pr), stem_of(owner, repo, int(pr))


def stem_of(owner, repo, pr):
    """The name of a pull request's files. a-b/c and a/b-c differ: no owner or repo name holds "+"."""
    return "%s%s%s-%d" % (owner, "+" if "-" in owner else "-", repo, pr)


def folder():
    return str(review_store().state_folder() / "runs")


def record_path(stem):
    return os.path.join(folder(), stem.lower() + ".json")


def read_record(stem):
    path, before = record_path(stem), record_path(stem.replace("+", "-"))
    if path != before and not os.path.exists(path):
        data = read_json(before)    # saved under the earlier name
        if not isinstance(data, dict):
            return None
        if not alive(data):    # a running review's runner still writes the earlier name
            shutil.copy2(before, path)    # copied, as another pull may use that name
        return data
    data = read_json(path)
    return data if isinstance(data, dict) else None


def alive(record):
    pid, state = record.get("pid"), record.get("state")
    if not isinstance(pid, int) or pid <= 1:
        return False
    # The runner ends before a stubborn reviewer does. The time limit frees the pull request if the helper dies while stopping.
    if state == "stopping" and time.time() - record.get("stopping_at", 0) < STOPPING_SECONDS:
        return True
    return state in ("running", "stopping") and runner.living(pid, record.get("born"))


def running_count():
    try:
        names = os.listdir(folder())
    except OSError:
        return 0
    return sum(1 for n in names if n.endswith(".json") and not n.startswith(".") and alive(read_json(os.path.join(folder(), n)) or {}))


def refused(reason, message=""):
    return {"started": False, "reason": reason, "message": message}


def start_review(msg):
    allowed(msg, "start_review")
    owner, repo, pr, stem = target(msg)
    prompt = msg.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > PROMPT_MAX or "\0" in prompt or prompt.startswith("/"):
        raise HostError("bad-message", "the prompt is not usable")
    state, command = commands()
    if state != "ok":
        return refused("no-command", "No AI reviewer is set up. See Preferences.")
    if not shutil.which(os.path.expanduser(command[0]), path=search_path()):
        return refused("moved", "The AI reviewer has moved or was removed. Install it again.")
    since = ""
    if msg.get("since_review") is True:
        try:
            since = since_submitted(msg)
        except HostError as err:
            if err.state != "github":
                raise
            return refused("github", "GitHub could not be read. Try again.")
    make_private(folder())
    # held from the busy check to the record, so two presses cannot both start
    with review_store().locked(Path(folder())):
        return launch(msg, owner, repo, pr, stem, prompt, command, since)


def make_private(path):
    os.makedirs(path, mode=0o700, exist_ok=True)
    os.chmod(path, 0o700)


def launch(msg, owner, repo, pr, stem, prompt, command, since):
    old = read_record(stem)
    if old and alive(old):
        return refused("busy-pr")
    if running_count() >= MAX_AT_ONCE:
        return refused("busy-total")
    clone = msg.get("folder") if isinstance(msg.get("folder"), str) else ""
    if not (os.path.isabs(clone) and os.path.isdir(clone)):
        return refused("no-clone", "Set the folder of %s/%s in Preferences, under Repository folders." % (owner, repo))
    reviews = str(review_store().reviews_folder())
    make_private(reviews)
    name = "%s-%s" % (stem.replace("+", "--"), time.strftime("%Y%m%d-%H%M%S", time.gmtime()))
    name = name[-120:].lstrip(".-")
    env = {"AI_PR_REVIEW_PR": "https://github.com/%s/%s/pull/%d" % (owner, repo, pr),
           "AI_PR_REVIEW_FILE": os.path.join(reviews, name + ".json"),
           "PATH": search_path()}
    if since:
        env["AI_PR_REVIEW_SINCE"] = since
    command = filled([os.path.expanduser(command[0])] + command[1:], env["AI_PR_REVIEW_PR"], env["AI_PR_REVIEW_FILE"], since)
    record = {"owner": owner, "repo": repo, "pr": pr, "name": name, "command": command, "cwd": clone, "env": env,
              "prompt": prompt, "state": "running", "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    path = record_path(stem)
    prompt_file = path[:-5] + ".prompt"
    with os.fdopen(os.open(prompt_file, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
        f.write(prompt)
    # The runner waits for its pid to be in the record before it reads it.
    proc = subprocess.Popen([sys.executable, "-I", "-c",
                             "import runpy,sys,time;sys.stdin.read();sys.argv=sys.argv[1:];runpy.run_path(sys.argv[0],run_name='__main__')",
                             runner.__file__, path, prompt_file],
                            stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    runner.write(path, dict(record, pid=proc.pid, born=runner.born(proc.pid)))
    proc.stdin.close()
    return {"started": True}


def since_submitted(msg):
    """The commit of your last submitted review, for Review new commits. Empty after a force push: the whole pull request."""
    from ops import since as checks
    found = checks.since_check({"caller": msg.get("caller"), "owner": msg.get("owner"), "repo": msg.get("repo"), "pr": msg.get("pr"),
                                "comment_ids": [], "folder": msg.get("folder")})
    return "" if found["force_pushed"] or not found["review"] else found["review"]["sha"]


def cancel_review(msg):
    allowed(msg, "cancel_review")
    stem = target(msg)[3]
    record = read_record(stem)
    if not record or not alive(record):
        return {"cancelled": False, "reason": "not-running"}
    runner.write(record_path(stem), dict(record, state="stopping", stopping_at=time.time()))
    runner.stop(record["pid"], record.get("born"))
    with review_store().locked(Path(folder())):
        if (read_record(stem) or {}).get("pid") == record["pid"]:
            runner.write(record_path(stem), dict(record, state="cancelled", finished_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())))
    return {"cancelled": True}


OPS = {"start_review": start_review, "cancel_review": cancel_review}
