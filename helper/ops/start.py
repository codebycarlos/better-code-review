"""What the helper's requests share: the pull request a message names, and where to look for programs."""
import os
import re

from ops import HostError, review_store

NAME = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$")
REPO = re.compile(r"^(?!\.\.?$)[A-Za-z0-9_.][A-Za-z0-9._-]{0,99}$")
EXTRA_PATH = ("~/.local/bin", "/opt/homebrew/bin", "/usr/local/bin")


def search_path():
    """PATH with the usual install places added. Chrome starts the helper with a short PATH."""
    have = [p for p in os.environ.get("PATH", "").split(os.pathsep) if p]
    return os.pathsep.join(have + [p for p in map(os.path.expanduser, EXTRA_PATH) if p not in have])


def folder():
    """Where the helper keeps what it caches."""
    return str(review_store().state_folder() / "runs")


def target(msg):
    owner, repo, pr = (str(msg.get(k, "")) for k in ("owner", "repo", "pr"))
    if not NAME.fullmatch(owner) or not REPO.fullmatch(repo) or not (pr.isascii() and pr.isdigit() and 0 < len(pr) <= 9 and int(pr)):
        raise HostError("bad-message", "owner, repo and pr are needed")
    return owner, repo, int(pr), "%s-%s-%d" % (owner, repo, int(pr))
