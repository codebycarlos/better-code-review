"""The open_editor request. It never calls GitHub.

Who may call them (the CALLERS table): a GitHub tab (`caller` "github") after a real click, and the extension's own pages
(`caller` "extension"). The service worker sets `caller` on every message; a message without one of these values is refused.
"""
import os
import re
import shutil
import subprocess

from ops import HostError, clones, read_report, review_id_of, review_path, review_store

CALLERS = {"open_editor": ("github", "extension")}
REPO_PART = re.compile(r"^(?!\.\.?$)[A-Za-z0-9_.][A-Za-z0-9._-]{0,99}$")
MAX_LINE = 10000000
PLAIN_NAME = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._+-]{0,63}$")


def allowed(msg, op):
    if not isinstance(msg, dict) or msg.get("caller") not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


EDITORS = ("zed", "code", "cursor", "subl", "idea", "nvim-qt", "open", "codium", "code-insiders")


def editor_command(target, line, command="zed"):
    """The argument list that opens target (an absolute path) at line. The editor is one command name, never a shell string."""
    command = command or "zed"
    if not isinstance(command, str) or not PLAIN_NAME.fullmatch(command):
        raise HostError("editor-missing", "Use one command name as the editor, such as code. No spaces or arguments.")
    if command not in EDITORS and shutil.which(command) is None:
        raise HostError("editor-missing", "No command named %s is on your PATH." % command)
    spot = "%s:%d" % (target, line) if line else target
    if command in ("code", "codium", "code-insiders"):
        return [command, "-g", spot]
    return [command, spot]


def repo_of(path):
    meta = read_report(path).get("meta") or {}
    return meta.get("owner"), meta.get("repo")


def checkout_of(path, code_folder=""):
    """The real path of the local clone of the review's repository (local_clone.py), or None."""
    owner, repo = repo_of(path)
    return clones().checkout((), owner, repo, "", code_folder if isinstance(code_folder, str) else "")


def no_checkout(path, code_folder=""):
    """The no-checkout error for a review, naming the clone that is missing."""
    owner, repo = repo_of(path)
    return HostError("no-checkout", clones().missing_words(owner, repo, code_folder if isinstance(code_folder, str) else ""))


def inside(real, root):
    return clones().inside(real, root)


def open_editor(msg):
    """Opens a file of the repository's checkout in the configured editor, at a line. A path outside the checkout is refused.
    The repository is the review's, or without a review the owner and repo given."""
    allowed(msg, "open_editor")
    path = review_path(msg.get("review_id")) if msg.get("review_id") else None
    owner, repo = (str(msg.get(k) or "") for k in ("owner", "repo"))
    if path is None and not all(REPO_PART.fullmatch(v) for v in (owner, repo)):
        raise HostError("bad-message", "a review_id, or an owner and a repo, is needed")
    given, line = msg.get("path"), msg.get("line")
    if not isinstance(given, str) or not given or "\0" in given or len(given) > 4096:
        raise HostError("bad-message", "path must be a file path")
    if line is not None and (isinstance(line, bool) or not isinstance(line, int) or not 1 <= line <= MAX_LINE):
        raise HostError("bad-message", "line must be a whole number from 1")
    if path is None:
        folder = msg.get("code_folder")
        root = clones().checkout((), owner, repo, "", folder if isinstance(folder, str) else "")
        if root is None:
            raise HostError("no-checkout", clones().missing_words(owner, repo, folder if isinstance(folder, str) else ""))
    else:
        root = checkout_of(path, msg.get("code_folder"))
        if root is None:
            raise no_checkout(path, msg.get("code_folder"))
    real = os.path.realpath(given if os.path.isabs(given) else os.path.join(root, given))
    if not inside(real, root):
        raise HostError("outside-checkout", "That path is outside the checkout.")
    if not os.path.isfile(real):
        raise HostError("no-file", given[:120])
    command = editor_command(real, line, msg.get("editor"))
    try:
        subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError:
        raise HostError("editor-missing", "The editor could not start. Change Editor in the settings.")
    return {"opened": os.path.relpath(real, root)}


OPS = {"open_editor": open_editor}
