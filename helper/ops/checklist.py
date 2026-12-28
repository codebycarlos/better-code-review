"""What the helper needs, for Preferences (through hello) and for ./install to print."""
import os
import shutil

from ops import start

NAMES = {"claude": "Claude Code", "codex": "Codex"}
ADAPTERS = "~/.local/share/better-code-review/adapters"


def ais():
    """The AIs on this computer: claude and codex by their commands, any other by its adapter."""
    found = [name for name in NAMES if shutil.which(name, path=start.search_path())]
    folder = os.path.expanduser(ADAPTERS)
    for name in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        own = os.path.join(folder, name, "adapter")
        if name not in NAMES and os.path.isfile(own) and os.access(own, os.X_OK):
            found.append(name)
    return found


def lines(github):
    """The list ./install prints. github is "ok", "signed-out" or "no-gh"."""
    found = ", ".join(NAMES.get(name, name) for name in ais())
    return ["Helper status:",
            "- Chrome: open Preferences, then Helper, to see that it is connected.",
            {"ok": "- GitHub: signed in.",
             "signed-out": "- GitHub: not signed in. The helper needs this to read your pull requests. Run: gh auth login",
             "no-gh": "- GitHub: not signed in. The helper needs this to read your pull requests. "
                      "Install gh from https://cli.github.com, then run: gh auth login"}[github],
            "- AI (optional): %s found. To use it, open Preferences, then Your AI, and press Connect." % found if found else
            "- AI (optional): none found. Everything else works without it. To add one later, open Preferences, then Your AI."]
