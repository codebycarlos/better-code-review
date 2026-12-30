"""The request that tells the AI review row who `gh` is signed in as and what state the pull request is in: github_info.

Reads two things with gh and nothing else: the signed-in login (`gh api user`) and the pull request's state, author and head
commit (`gh pr view`). It starts nothing, writes nothing and calls no model. A gh that is missing, signed out or offline is a normal
reply with `unavailable` set (the row then says nothing about the state), never an error.

    login        the login gh is signed in as, or ""
    state        OPEN, MERGED or CLOSED, or "" when it could not be read
    author       the pull request author's login, or ""
    head         the head commit sha, or ""
    own          true when the author is the signed-in user
    unavailable  why gh could not be read, or ""

Who may call it (the CALLERS table): a GitHub tab (`caller` "github") and the extension's own pages (`caller` "extension").

github_signed_in, for the side panel only, says whether gh holds a sign-in at all.
"""
import json
import os
import re
import shutil
import subprocess

from ops import SHA, HostError
from ops import pull

CALLERS = {"github_info": ("github", "extension"), "github_signed_in": ("extension",)}
LOGIN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9-]{0,38}(\[bot\])?$")
STATES = ("OPEN", "MERGED", "CLOSED")
TIMEOUT = 20


def allowed(msg, op):
    caller = msg.get("caller") if isinstance(msg, dict) else None
    if caller not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def run(args, stdin=None, timeout=TIMEOUT):
    """(stdout, first line of stderr, exit code). Raises RuntimeError when gh cannot start or does not answer."""
    path = pull.search_path()
    exe = shutil.which("gh", path=path)
    if not exe:
        raise RuntimeError("gh is not installed")
    try:
        done = subprocess.run([exe] + args, input=None if stdin is None else stdin.encode("utf-8"),
                              stdin=subprocess.DEVNULL if stdin is None else None, capture_output=True, timeout=timeout,
                              env=dict(os.environ, PATH=path))
    except (OSError, subprocess.SubprocessError) as err:
        raise RuntimeError("gh did not answer: %s" % type(err).__name__)
    line = (done.stderr.decode("utf-8", "replace").strip().splitlines() or [""])[0]
    # not text mode: that reads a lone CR as a new line, which would hide code in a diff
    return done.stdout.decode("utf-8", "replace").replace("\r\n", "\n"), line[:200], done.returncode


def gh(args, stdin=None, timeout=TIMEOUT):
    """The text gh prints, or raises RuntimeError with one line saying why not."""
    out, line, code = run(args, stdin, timeout)
    if code != 0:
        raise RuntimeError(line or "gh failed")
    return out


def clean_login(value):
    text = value.strip() if isinstance(value, str) else ""
    return text if LOGIN.fullmatch(text) else ""


def github_info(msg):
    allowed(msg, "github_info")
    owner, repo, pr = pull.target(msg)
    out = {"login": "", "state": "", "author": "", "head": "", "own": False, "unavailable": ""}
    try:
        out["login"] = clean_login(gh(["api", "user", "--jq", ".login"]))
        data = json.loads(gh(["pr", "view", str(pr), "--repo", "%s/%s" % (owner, repo), "--json", "state,author,headRefOid"]))
    except (RuntimeError, ValueError) as err:
        out["unavailable"] = str(err)[:200]
        return out
    if not isinstance(data, dict):
        out["unavailable"] = "gh gave no readable answer"
        return out
    state = str(data.get("state") or "").upper()
    author = data.get("author")
    head = str(data.get("headRefOid") or "")
    out["state"] = state if state in STATES else ""
    out["author"] = clean_login(author.get("login") if isinstance(author, dict) else "")
    out["head"] = head if SHA.fullmatch(head) else ""
    out["own"] = bool(out["login"]) and out["login"].lower() == out["author"].lower()
    return out


def github_signed_in(msg):
    """Whether gh holds a sign-in for github.com. Reads only gh's own files, so it answers with no network. The token is not kept."""
    allowed(msg, "github_signed_in")
    try:
        gh(["auth", "token", "--hostname", "github.com"])
    except RuntimeError as err:
        return {"signed_in": "no oauth token" not in str(err).lower() and "not logged" not in str(err).lower()}
    return {"signed_in": True}


OPS = {"github_info": github_info, "github_signed_in": github_signed_in}
