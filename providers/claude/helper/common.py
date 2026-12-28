"""Settings, paths, and the two programs the helper runs: claude and gh."""
import datetime
import json
import os
import re
import shutil
import signal
import subprocess
import tempfile
import time
from pathlib import Path

# Copying this folder to make your own? Change this one word.
PROVIDER_ID = "claude"

HOST_NAME = "com.better_code_review." + PROVIDER_ID
NAME = "Claude sample"
ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.path.expanduser("~/.local/share/better-code-review/" + PROVIDER_ID))
DEFAULTS = {"model": "sonnet", "effort": "low", "review_minutes": 45}
FOLDERS = ("~/.local/bin", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin")
PR_URL = re.compile(r"^https://github\.com/([A-Za-z0-9-]+)/([A-Za-z0-9._-]+)/pull/([1-9][0-9]*)$")


class Failure(Exception):
    def __init__(self, message, code="failed"):
        super().__init__(message)
        self.code = code


def manifest():
    return json.loads((ROOT / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8"))


def label(skill):
    one = manifest()
    return "%s %s, %s" % (one["name"], one["version"], skill)


def read_json(path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, temp = tempfile.mkstemp(dir=str(path.parent), prefix=".tmp-")
    with os.fdopen(handle, "w", encoding="utf-8") as out:
        json.dump(value, out)
    os.replace(temp, path)


def config():
    return dict(DEFAULTS, **(read_json(DATA / "config.json") or {}))


def now():
    # reviews sort by this, so two made in one second still need an order
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def search_path():
    named = os.environ.get("PATH", "").split(os.pathsep)
    return os.pathsep.join(dict.fromkeys(named + [os.path.expanduser(f) for f in FOLDERS]))


def find(tool):
    found = shutil.which(tool, path=search_path())
    if not found:
        raise Failure("%s was not found. Install it, then run the plugin's setup again." % tool, "setup")
    return found


def text_of(raw):
    """Not text mode: that reads a lone CR as a new line, which would hide code from the parsed diff."""
    return raw.decode("utf-8", "replace").replace("\r\n", "\n")


def gh(args, stdin=None, timeout=60):
    try:
        ran = subprocess.run([find("gh")] + args, input=None if stdin is None else stdin.encode("utf-8"),
                             stdin=subprocess.DEVNULL if stdin is None else None, capture_output=True, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired):
        raise Failure("GitHub did not answer. Try again.")
    if ran.returncode:
        said = ran.stderr.decode("utf-8", "replace")
        line = (said.strip().splitlines() or ["gh failed"])[0]
        if "auth login" in said:
            raise Failure("GitHub is signed out. Run gh auth login in a terminal.", "setup")
        raise Failure(("GitHub said: " + line)[:200])
    return text_of(ran.stdout)


RUNNING = []


def kill_children():
    for child in RUNNING:
        if child.poll() is None:
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except OSError:
                pass


def claude_args(tools, settings, schema=None):
    one = config()
    args = [find("claude"), "-p", "--model", one["model"], "--restricted", "--strict-mcp-config",
            "--tools", tools, "--disallowedTools", "mcp__*", "--permission-mode", "dontAsk",
            "--no-session-persistence", "--output-format", "stream-json", "--verbose",
            "--settings", json.dumps(settings)]
    if one["effort"]:
        args += ["--effort", one["effort"]]
    if schema:
        args += ["--json-schema", json.dumps(schema)]
    return args


def run_claude(args, prompt, cwd, timeout, extra_env=None, group=True):
    """Returns (init event, result event, standard error). Either event may be empty."""
    env = dict(os.environ, PATH=search_path(), CLAUDE_CODE_DISABLE_ARTIFACT="1", **(extra_env or {}))
    try:
        child = subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, encoding="utf-8", errors="replace", start_new_session=group)
    except OSError:
        raise Failure("Claude could not be started. Run the plugin's setup again.", "setup")
    RUNNING.append(child)
    try:
        out, err = child.communicate(prompt, timeout=timeout)
    except subprocess.TimeoutExpired:
        if group:
            kill_children()
        else:
            child.kill()
        child.communicate()
        raise Failure("Claude took too long. Try again with fewer comments.")
    init, result = {}, {}
    for line in out.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if not isinstance(event, dict):
            continue
        if event.get("type") == "system" and event.get("subtype") == "init":
            init = event
        elif event.get("type") == "result":
            result = event
    return init, result, err


def claude_failure(result, err):
    said = str(result.get("result") or err or "")
    if re.search(r"/login|not logged in|authentication", said, re.I):
        return Failure("Claude is signed out. Run claude in a terminal and type /login.", "setup")
    if re.search(r"usage limit|limit reached|hit your .*limit", said, re.I):
        return Failure("Your Claude usage limit is reached. Try again later.")
    return Failure("Claude could not finish. Try again.")


def structured(result, err):
    value = result.get("structured_output")
    if result.get("is_error") or not isinstance(value, dict):
        raise claude_failure(result, err)
    return value
