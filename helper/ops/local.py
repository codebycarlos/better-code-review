"""Requests that stay on this machine: note, prompt_text and open_editor. They never call GitHub.

Who may call them (the CALLERS table): a GitHub tab (`caller` "github") after a real click, and the extension's own pages
(`caller` "extension"). The service worker sets `caller` on every message; a message without one of these values is refused.

Notes are kept by store.py, one comment file for each pull request.
"""
import json
import os
import re
import shutil
import subprocess

from ops import HostError, clones, read_report, review_id_of, review_path, review_store

CALLERS = {"note": ("github", "extension"), "prompt_text": ("github", "extension"), "open_editor": ("github", "extension")}
NOTE_MAX = 4000
REPO_PART = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$")
FINDING_ID = re.compile(r"^[A-Za-z0-9._:/#@+-]{1,120}$")
MARKER = re.compile(r"<!--[ \t]*pr-review:.*?-->", re.S)
FENCE = re.compile(r"```suggestion[^\n]*\n(.*?)```", re.S)
RULE_NUMBER = re.compile(r"\d{1,3}(\.\d{1,3}){0,3}[a-z]?")
MAX_LINE = 10000000
PLAIN_NAME = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._+-]{0,63}$")


def allowed(msg, op):
    if not isinstance(msg, dict) or msg.get("caller") not in CALLERS[op]:
        raise HostError("not-allowed", "%s is not open to this caller." % op)


def finding_id(msg):
    value = msg.get("finding_id")
    if not isinstance(value, str) or not FINDING_ID.fullmatch(value):
        raise HostError("bad-message", "finding_id must be the finding's id")
    return value


def find_finding(report, wanted):
    for row in report.get("findings") or []:
        if isinstance(row, dict) and str(row.get("id")) == wanted:
            return row
    raise HostError("finding-missing", wanted)


def read_notes(path):
    """{"findings": {finding id: note}} for a review."""
    return {"findings": review_store().read_notes(review_id_of(path))["notes"]}


def write_notes(path, data):
    review_store().write_notes(review_id_of(path), notes=data.get("findings") or {})


def note_of(data, wanted):
    found = data.get("findings")
    value = found.get(wanted) if isinstance(found, dict) else None
    return value if isinstance(value, str) else ""


def note(msg):
    """Reads the author's Note for the AI for one finding, or saves it when `text` is given (empty text removes it)."""
    allowed(msg, "note")
    path = review_path(msg.get("review_id"))
    wanted = finding_id(msg)
    find_finding(read_report(path), wanted)
    data = read_notes(path)
    if "text" not in msg:
        return {"finding_id": wanted, "note": note_of(data, wanted)}
    text = msg["text"]
    if not isinstance(text, str):
        raise HostError("bad-message", "text must be text")
    text = text.replace("\0", "")
    if len(text) > NOTE_MAX:
        raise HostError("bad-message", "A note is at most %d characters." % NOTE_MAX)
    found = data.get("findings") if isinstance(data.get("findings"), dict) else {}
    if text.strip():
        found[wanted] = text
    else:
        found.pop(wanted, None)
    data = dict(data, v=1, findings=found)
    write_notes(path, data)
    return {"finding_id": wanted, "note": text if text.strip() else ""}


def comment_of(report, wanted):
    for row in report.get("comments") or []:
        if isinstance(row, dict) and str(row.get("finding")) == wanted:
            return row
    return {}


def spot(finding, comment):
    """path:line for the first line of the prompt, path:start-line for a range, the path alone with no line, '' with no file."""
    path = str(finding.get("path") or comment.get("path") or "")
    line = comment.get("line") or finding.get("line")
    start = comment.get("start_line") or finding.get("start_line")
    if not path:
        return ""
    if not line:
        return path
    is_range = isinstance(start, int) and isinstance(line, int) and 0 < start < line
    return "%s:%s-%s" % (path, start, line) if is_range else "%s:%s" % (path, line)


def rule_lines(finding):
    """The written rule a finding rests on, as lines of the prompt: its number and name, then its text. [] with no rule.
    A convention of General means no written rule covers the finding."""
    field = lambda name: str(finding.get(name) or "").strip()
    convention = field("convention")
    if convention.lower() == "general":
        return []
    number = field("rule_id") if RULE_NUMBER.fullmatch(field("rule_id")) else ""
    name = field("rule_title") or convention
    full = field("convention_text")
    has_rule = bool(name or number or full)
    if not has_rule:
        return []
    head = "Team convention" + (" " + number if number else "") + (": " + name if name else "")
    second_name = convention != name
    return ["", head] + ([convention] if second_name else []) + ([full] if full else [])


def prompt_text(msg):
    """The text Copy fix prompt puts on the clipboard, built from the saved review and the author's note. No model is called."""
    allowed(msg, "prompt_text")
    path = review_path(msg.get("review_id"))
    wanted = finding_id(msg)
    report = read_report(path)
    finding = find_finding(report, wanted)
    comment = comment_of(report, wanted)
    body = MARKER.sub("", str(comment.get("body") or "")).strip()
    fix = FENCE.search(body)
    fix_text = str(finding.get("fix") or "").strip() or (fix.group(1).rstrip() if fix else "")
    mine = note_of(read_notes(path), wanted).strip()
    said = FENCE.sub("", body).strip() or str(finding.get("headline") or finding.get("summary") or "").strip()
    place = spot(finding, comment)
    lines = ["Address this review finding in %s" % place if place else "Address this review finding"]
    if comment.get("side") == "LEFT":
        lines.append("It is about the old version of the file.")
    if said:
        lines += ["", said]
    lines += rule_lines(finding)
    if finding.get("quote"):
        lines += ["", "Flagged code:", "```", str(finding["quote"]), "```"]
    if fix_text:
        lines += ["", "Suggested change:", "```", fix_text, "```"]
    if mine:
        lines += ["", "My note for you:", mine]
    lines += ["", "Do not change anything else."]
    return {"finding_id": wanted, "text": "\n".join(lines) + "\n"}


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


def no_checkout(path):
    """The no-checkout error for a review, naming the clone that is missing."""
    return HostError("no-checkout", clones().missing_words(*repo_of(path)))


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
            raise HostError("no-checkout", clones().missing_words(owner, repo))
    else:
        root = checkout_of(path, msg.get("code_folder"))
        if root is None:
            raise no_checkout(path)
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


OPS = {"note": note, "prompt_text": prompt_text, "open_editor": open_editor}
