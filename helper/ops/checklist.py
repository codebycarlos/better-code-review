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
            "- Connected to Chrome: not checked yet. Open Preferences, then Helper.",
            {"ok": "- GitHub signed in: yes.",
             "signed-out": "- GitHub signed in: no. Run: gh auth login",
             "no-gh": "- GitHub signed in: no. Install gh from https://cli.github.com, then run: gh auth login"}[github],
            "- AI found: %s. Connect it in Preferences, under Your AI." % found if found else
            "- AI found: none. Install Claude Code or Codex and sign in, or ask your AI agent for an adapter: "
            "in Preferences, under Your AI, choose Other."]
