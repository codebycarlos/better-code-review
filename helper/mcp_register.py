"""Adds the helper's `mcp` mode to the AI tools on this computer, and takes it off. A tool that is missing is skipped."""
import shutil
import subprocess

NAME = "better-code-review"
# tool -> (arguments before the name, to add; to remove)
TOOLS = {"claude": (["mcp", "add", "--scope", "user"], ["mcp", "remove", "--scope", "user"]),
         "codex": (["mcp", "add"], ["mcp", "remove"])}


def run(args):
    try:
        return subprocess.run(args, capture_output=True, timeout=30, stdin=subprocess.DEVNULL).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def unregister():
    for tool, (_, remove) in TOOLS.items():
        exe = shutil.which(tool)
        if exe:
            run([exe] + remove + [NAME])


def register(launcher):
    """The tools it was added to."""
    done = []
    for tool, (add, remove) in TOOLS.items():
        exe = shutil.which(tool)
        if not exe:
            continue
        run([exe] + remove + [NAME])     # the launcher's path changes with the version
        if run([exe] + add + [NAME, "--", str(launcher), "mcp"]):
            done.append(tool)
    return done
