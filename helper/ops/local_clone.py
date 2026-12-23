"""Where a review's repository is checked out on this machine. The helper's Open in editor, mechanical changes and the AI review use it.

checkout(named, owner, repo, branch) is the one entry: the folder the review names when it is still there, else the local clone of
owner/repo under ~/Code. It reads folder names, .git, a git config file and HEAD. It starts no process, writes nothing, keeps nothing
between calls and never leaves the home folder.
"""
import json
import os
import re

NAME = re.compile(r"^(?!\.\.?$)[A-Za-z0-9_.][A-Za-z0-9._-]{0,99}$")
ROOT = "Code"
SAVED = "~/.config/ai-pr-review/extension.json"     # what ./install asked for
DEPTH = 2
MAX_FOLDERS = 20000
MAX_BYTES = 200000
SKIP = ("node_modules",)
ORIGIN = re.compile(r'^\[\s*remote\s+"origin"\s*\]$', re.I)
HEAD_REF = "ref: refs/heads/"
GITDIR = "gitdir:"


def inside(real, root):
    """True for a real path that is root or below it."""
    try:
        return os.path.commonpath([real, root]) == root
    except ValueError:
        return False


def home():
    return os.path.realpath(os.path.expanduser("~"))


def read(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read(MAX_BYTES)
    except OSError:
        return ""


def is_name(value):
    return isinstance(value, str) and bool(NAME.fullmatch(value))


def subfolders(folder, limit):
    """The folders directly in folder, by name. Hidden ones are skipped. A link is followed only to a place inside limit."""
    out = []
    try:
        entries = sorted(os.scandir(folder), key=lambda e: e.name)
    except OSError:
        return out
    for entry in entries:
        skipped = entry.name.startswith(".") or entry.name in SKIP
        if skipped:
            continue
        try:
            is_dir, linked = entry.is_dir(), entry.is_symlink()
        except OSError:
            continue
        stays = not linked or inside(os.path.realpath(entry.path), limit)
        wanted = is_dir and stays
        if wanted:
            out.append(entry.path)
    return out


def folders(base, limit):
    """(folder, depth) for base and the folders one and two levels below it."""
    out, level = [(base, 0)], [base]
    for depth in range(1, DEPTH + 1):
        level = [path for folder in level for path in subfolders(folder, limit)][:MAX_FOLDERS]
        out.extend((path, depth) for path in level)
    return out[:MAX_FOLDERS]


def git_folders(folder, limit):
    """(own, shared, main) for a checkout: its own git folder (HEAD), the shared one (config), and True for the main checkout.
    None for a folder with no .git, and for one whose git folders are outside limit. A worktree's .git is a file naming its git folder."""
    dot = os.path.join(folder, ".git")
    main = os.path.isdir(dot)
    own = dot
    if not main:
        first = read(dot).split("\n")[0].strip()
        if not first.startswith(GITDIR):
            return None
        own = os.path.join(folder, first[len(GITDIR):].strip())
    own = os.path.realpath(own)
    named = read(os.path.join(own, "commondir")).strip()
    shared = os.path.realpath(os.path.join(own, named or "."))
    for path in (own, shared):
        usable = inside(path, limit) and os.path.isdir(path)
        if not usable:
            return None
    return own, shared, main


def origin_url(shared):
    """remote.origin.url of the config file in a git folder, or ''. The last url of the section wins, as git has it."""
    here, url = False, ""
    for line in read(os.path.join(shared, "config")).split("\n"):
        line = line.strip()
        if line.startswith("["):
            here = bool(ORIGIN.match(line))
            continue
        key, sep, value = line.partition("=")
        is_url = bool(sep) and key.strip().lower() == "url"
        ours = here and is_url
        if ours:
            url = value.strip().strip('"')
    return url


def is_origin(url, owner, repo):
    """True for a url that ends in owner/repo or owner/repo.git, after a / or a : (the https and ssh forms)."""
    tail = url.strip().rstrip("/").lower()
    if tail.endswith(".git"):
        tail = tail[:-4]
    want = ("%s/%s" % (owner, repo)).lower()
    return tail == want or tail.endswith(("/" + want, ":" + want))


def branch_of(own):
    """The branch a git folder's HEAD is on, or '' for a detached HEAD."""
    head = read(os.path.join(own, "HEAD")).strip()
    return head[len(HEAD_REF):] if head.startswith(HEAD_REF) else ""


def worktrees_on(shared, branch, base):
    """The linked worktrees of a clone that are on branch and still exist inside base (~/Code)."""
    out = []
    try:
        names = sorted(os.listdir(os.path.join(shared, "worktrees")))
    except OSError:
        return out
    for name in names:
        own = os.path.join(shared, "worktrees", name)
        dot = read(os.path.join(own, "gitdir")).strip()
        stale = branch_of(own) != branch or not dot
        if stale:
            continue
        folder = os.path.realpath(os.path.dirname(dot))
        kept = inside(folder, base) and os.path.isfile(os.path.join(folder, ".git"))
        if kept:
            out.append(folder)
    return out


def saved_folder():
    """The code folder given to ./install, or ''. The extension's own setting comes before it."""
    try:
        value = json.loads(read(os.path.expanduser(SAVED))).get("code_folder")
    except (ValueError, AttributeError):
        return ""
    return value if isinstance(value, str) else ""


def find(owner, repo, branch="", code_folder=""):
    """The real path of the local clone of owner/repo under ~/Code, or None. With more than one, the order is: one whose current
    branch is the review's branch (a worktree of the clone counts), then the main checkout before a worktree, then the nearest to
    ~/Code, then by name."""
    known = is_name(owner) and is_name(repo)
    if not known:
        return None
    limit = home()
    base = os.path.realpath(os.path.join(limit, os.path.expanduser(code_folder or saved_folder() or ROOT)))
    usable = inside(base, limit) and os.path.isdir(base)
    if not usable:
        return None
    branch = str(branch or "")
    found = {}
    for folder, depth in folders(base, limit):
        git = git_folders(folder, limit)
        ours = git is not None and is_origin(origin_url(git[1]), owner, repo)
        if not ours:
            continue
        own, shared, main = git
        real = os.path.realpath(folder)
        on_branch = bool(branch) and branch_of(own) == branch
        found.setdefault(real, (not on_branch, not main, depth, real))
        for other in (worktrees_on(shared, branch, base) if branch else []):
            found.setdefault(other, (False, True, DEPTH + 1, other))
    return min(found.values())[3] if found else None


def checkout(named, owner, repo, branch="", code_folder=""):
    """The real path of the review's checkout, or None: the first named folder that is still there, else the clone find() gives."""
    for given in named:
        is_folder = isinstance(given, str) and os.path.isdir(given)
        if is_folder:
            return os.path.realpath(given)
    return find(owner, repo, branch, code_folder)


def missing_words(owner, repo, code_folder=""):
    """What to tell the user after checkout() gives None. It names the code folder that was looked in."""
    known = is_name(owner) and is_name(repo)
    folder = os.path.normpath(os.path.join(home(), os.path.expanduser(code_folder or saved_folder() or ROOT)))
    if folder == home() or folder.startswith(home() + os.sep):
        folder = "~" + folder[len(home()):]
    return "No local clone of %s was found under %s." % ("%s/%s" % (owner, repo) if known else "this repository", folder)
