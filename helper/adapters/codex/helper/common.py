"""Settings, paths, and the two programs the helper runs: codex and gh."""
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

NAME = "Codex"
VERSION = "0.2.0"
ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.path.expanduser("~/.local/share/better-code-review/codex"))
FOLDERS = ("~/.local/bin", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin")
PR_URL = re.compile(r"^https://github\.com/([A-Za-z0-9-]+)/([A-Za-z0-9._-]+)/pull/([1-9][0-9]*)$")

# Codex gets only these from the environment, so no GitHub token reaches it.
KEEP = ("HOME", "USER", "LOGNAME", "TMPDIR", "SHELL", "LANG", "CODEX_HOME", "CODEX_API_KEY",
        "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "SSL_CERT_FILE")
LOCKED_DOWN = ('approval_policy="never"', 'web_search="disabled"', "project_doc_max_bytes=0",
               "features.shell_tool=false", "features.apps=false", "features.hooks=false",
               "features.multi_agent=false", "features.remote_plugin=false")

# What cancel() has to end and remove: each short call's process and its temporary folder.
RUNNING = []
STARTING = threading.RLock()


class Failure(Exception):
    def __init__(self, message, code="failed"):
        super().__init__(message)
        self.code = code


def read_json(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, temp = tempfile.mkstemp(dir=str(path.parent), prefix=".tmp-")
    with os.fdopen(handle, "w", encoding="utf-8") as out:
        json.dump(value, out)
    os.replace(temp, path)


def config():
    return dict({"review_minutes": 45, "codex": ""}, **(read_json(DATA / "config.json") or {}))


def search_path():
    named = os.environ.get("PATH", "").split(os.pathsep)
    return os.pathsep.join(dict.fromkeys(named + [os.path.expanduser(f) for f in FOLDERS]))


def find(tool):
    wanted = config()["codex"] if tool == "codex" else ""
    found = shutil.which(wanted or tool, path=search_path())
    if not found:
        raise Failure("%s was not found. Install it, then install the helper again." % tool, "setup")
    return found


def gh(args, timeout=60):
    try:
        ran = subprocess.run([find("gh")] + args, stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired):
        raise Failure("GitHub did not answer. Try again.")
    if ran.returncode:
        said = ran.stderr.decode("utf-8", "replace")
        if "too_large" in said or "HTTP 406" in said:
            raise Failure("The change is too large for GitHub to send. Split the pull request.")
        if "auth login" in said:
            raise Failure("GitHub is signed out. Run gh auth login in a terminal.", "setup")
        raise Failure("GitHub could not be read. Try again.")
    # not text mode: that reads a lone CR as a new line, which would hide code from the parsed diff
    return ran.stdout.decode("utf-8", "replace").replace("\r\n", "\n")


def prompt_for(job):
    try:
        return (ROOT / "prompts" / (job + ".md")).read_text(encoding="utf-8").strip()
    except OSError:
        raise Failure("The prompt file for this is missing. Install the helper again.", "setup")


def shape(**properties):
    """An object as Codex wants it described: every field is required and no other is allowed."""
    return {"type": "object", "properties": properties, "required": list(properties), "additionalProperties": False}


def rows(item):
    return {"type": "array", "items": item}


def end_group(child):
    try:
        os.killpg(child.pid, signal.SIGKILL)
    except OSError:
        pass


def cancel(*_):
    """Ends the short calls and this program at once, leaving nothing behind."""
    with STARTING:
        for child, temp in RUNNING:
            end_group(child)
            shutil.rmtree(temp, ignore_errors=True)
        os._exit(1)


def own_choice():
    """The model and effort your own Codex config names. The short jobs leave the rest of that file out."""
    try:
        home = os.environ.get("CODEX_HOME") or os.path.expanduser("~/.codex")
        top = re.split(r"(?m)^\s*\[", Path(home, "config.toml").read_text(encoding="utf-8"))[0]
    except (OSError, ValueError):
        return []
    found = re.findall(r"""(?m)^\s*(model|model_reasoning_effort)\s*=\s*["']([^"'\n]+)["']""", top)
    return [part for name, value in found for part in ("-c", '%s="%s"' % (name, value))]


def read_answer(child, log, out):
    tail = log.read_text(encoding="utf-8", errors="replace")[-4000:]
    print(tail, file=sys.stderr)
    if child.returncode:
        if re.search(r"not logged in|codex login|401 unauthorized", tail, re.I):
            raise Failure("Codex is signed out. Run codex login in a terminal.", "setup")
        if re.search(r"usage limit|limit reached|hit your .*limit", tail, re.I):
            raise Failure("Your Codex usage limit is reached. Try again later.")
        raise Failure("Codex could not finish. Try again.")
    answer = read_json(out)
    if not isinstance(answer, dict):
        raise Failure("Codex gave an answer in the wrong form. Try again.")
    return answer


def run_review(prompt, schema, cwd, timeout, lock_fd):
    """Your Codex as you set it up, in the repository's folder if you gave one. It stays in the review's process group."""
    with tempfile.TemporaryDirectory() as temp:
        wanted, out, log = (Path(temp, name) for name in ("schema.json", "answer.json", "log"))
        write_json(wanted, schema)
        args = [find("codex"), "exec", "--skip-git-repo-check", "--ephemeral", "--color", "never", "--cd", cwd,
                "--output-schema", str(wanted), "--output-last-message", str(out), "-"]
        with open(log, "w") as said:
            try:
                child = subprocess.Popen(args, cwd=cwd, env=dict(os.environ, PATH=search_path()), stdin=subprocess.PIPE,
                                         stdout=said, stderr=said, pass_fds=(lock_fd,))
            except OSError:
                raise Failure("Codex could not start. Install it again, then install the helper again.", "setup")
            child.communicate(prompt.encode("utf-8", "replace"), timeout=timeout)
        return read_answer(child, log, out)


def run_codex(prompt, schema, timeout):
    """One short job: no tools, in an empty folder, in a process group of its own, which ends with it."""
    with tempfile.TemporaryDirectory() as temp:
        empty, wanted, out, log = (Path(temp, name) for name in ("empty", "schema.json", "answer.json", "log"))
        empty.mkdir()
        write_json(wanted, schema)
        args = [find("codex"), "exec", "--sandbox", "read-only", "--skip-git-repo-check", "--ephemeral",
                "--ignore-user-config", "--ignore-rules", "--color", "never", "--cd", str(empty),
                "--output-schema", str(wanted), "--output-last-message", str(out)]
        for setting in LOCKED_DOWN:
            args += ["-c", setting]
        args += own_choice()
        env = dict({k: os.environ[k] for k in KEEP if k in os.environ}, PATH=search_path())
        with open(log, "w") as said:
            try:
                with STARTING:
                    child = subprocess.Popen(args + ["-"], cwd=str(empty), env=env, stdin=subprocess.PIPE, stdout=said,
                                             stderr=said, start_new_session=True)
                    RUNNING.append((child, temp))
            except OSError:
                raise Failure("Codex could not start. Install it again, then install the helper again.", "setup")
            try:
                child.communicate(prompt.encode("utf-8", "replace"), timeout=timeout)
            except subprocess.TimeoutExpired:
                end_group(child)
                child.wait()
                raise Failure("Codex took too long. Try again with fewer comments.")
            finally:
                if child.poll() is not None:
                    RUNNING.remove((child, temp))
        return read_answer(child, log, out)
