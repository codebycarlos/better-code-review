#!/usr/bin/env python3
"""Builds the two files of a helper release: python3 scripts/helper-release.py [folder]

better-code-review-helper.tar.gz holds what ./install --extension-id reads and the Claude and Codex connections, and nothing else.
better-code-review-helper.sh is the file people download: it holds the archive's SHA-256."""
import base64
import gzip
import hashlib
import io
import json
import re
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ARCHIVE = "better-code-review-helper.tar.gz"
SCRIPT = "better-code-review-helper.sh"
# every file by name: tests/helper/test-helper-release.py fails when the helper gains one that is not here
FILES = (
    "LICENSE",
    "extension/manifest.json",
    "format/VERSION",
    "format/check_review.py",
    "format/review.schema.json",
    "helper/host.py",
    "helper/mcp.py",
    "helper/mcp_register.py",
    "helper/ops/__init__.py",
    "helper/ops/ai_jobs.py",
    "helper/ops/checks.py",
    "helper/ops/comments.py",
    "helper/ops/conventions.py",
    "helper/ops/files.py",
    "helper/ops/github.py",
    "helper/ops/github_comments.py",
    "helper/ops/parts.py",
    "helper/ops/replies.py",
    "helper/ops/reviews.py",
    "helper/ops/runner.py",
    "helper/ops/settings_file.py",
    "helper/ops/shared.py",
    "helper/ops/since.py",
    "helper/ops/start.py",
    "helper/ops/status.py",
    "helper/ops/store.py",
    "helper/ops/threads.py",
    "install",
    "providers/claude/.claude-plugin/plugin.json",
    "providers/claude/LICENSE",
    "providers/claude/helper/checks.py",
    "providers/claude/helper/common.py",
    "providers/claude/helper/host.py",
    "providers/claude/helper/jobs.py",
    "providers/claude/helper/pulls.py",
    "providers/claude/helper/reviews.py",
    "providers/claude/helper/rulebook.py",
    "providers/claude/helper/runner.py",
    "providers/claude/hooks/hooks.json",
    "providers/claude/scripts/review.py",
    "providers/claude/scripts/setup.py",
    "providers/claude/skills/ask/SKILL.md",
    "providers/claude/skills/check/SKILL.md",
    "providers/claude/skills/disconnect/SKILL.md",
    "providers/claude/skills/improve/SKILL.md",
    "providers/claude/skills/reply/SKILL.md",
    "providers/claude/skills/review/SKILL.md",
    "providers/claude/skills/review/review-prompt.md",
    "providers/claude/skills/setup/SKILL.md",
    "providers/codex/helper/checks.py",
    "providers/codex/helper/common.py",
    "providers/codex/helper/jobs.py",
    "providers/codex/helper/provider.py",
    "providers/codex/helper/pulls.py",
    "providers/codex/helper/review.py",
    "providers/codex/helper/reviews.py",
    "providers/codex/helper/rulebook.py",
    "providers/codex/helper/threads.py",
    "providers/codex/prompts/ask.md",
    "providers/codex/prompts/check.md",
    "providers/codex/prompts/improve.md",
    "providers/codex/prompts/reply.md",
    "providers/codex/prompts/review.md",
    "providers/codex/setup.py",
)


def manifest():
    return json.loads((ROOT / "extension" / "manifest.json").read_text(encoding="utf-8"))


def extension_id():
    """The store's ID once protocol.ts names one, else the one the manifest's key gives."""
    source = (ROOT / "extension" / "lib" / "protocol.ts").read_text(encoding="utf-8")
    store = re.search(r"const STORE_ID = '([a-p]{32})?';", source)
    if not store:
        raise SystemExit("extension/lib/protocol.ts has no STORE_ID line, or what it holds is not an extension ID.")
    if store[1]:
        return store[1]
    digest = hashlib.sha256(base64.b64decode(manifest()["key"])).hexdigest()[:32]
    return "".join(chr(ord("a") + int(c, 16)) for c in digest)


def archive():
    """The same bytes for the same files, whoever builds them."""
    out = io.BytesIO()
    with gzip.GzipFile(fileobj=out, mode="wb", mtime=0, filename="") as zipped:
        with tarfile.open(fileobj=zipped, mode="w", format=tarfile.USTAR_FORMAT) as tar:
            for name in FILES:
                data = (ROOT / name).read_bytes()
                entry = tarfile.TarInfo(name)
                entry.size, entry.mode = len(data), 0o755 if name == "install" else 0o644
                tar.addfile(entry, io.BytesIO(data))
    return out.getvalue()


def build(folder):
    folder.mkdir(parents=True, exist_ok=True)
    data = archive()
    (folder / ARCHIVE).write_bytes(data)
    script = (ROOT / "scripts" / "release" / (SCRIPT + ".in")).read_text(encoding="utf-8")
    for name, value in (("VERSION", manifest()["version"]), ("SHA256", hashlib.sha256(data).hexdigest()), ("EXTENSION_ID", extension_id())):
        script = script.replace("@%s@" % name, value)
    (folder / SCRIPT).write_text(script, encoding="utf-8")
    return folder / ARCHIVE, folder / SCRIPT


if __name__ == "__main__":
    for made in build(Path(sys.argv[1] if len(sys.argv) > 1 else "release")):
        print(made)
