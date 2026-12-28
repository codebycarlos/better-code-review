#!/usr/bin/env python3
"""Builds the zip for the Chrome Web Store: python3 scripts/package.py [out.zip]

The manifest goes in without "key": the store refuses it on the first upload and gives the item its own."""
import json
import subprocess
import sys
import zipfile
from pathlib import Path

EXT = Path(__file__).resolve().parent.parent / "extension"
# what only development needs
LEFT_OUT = {"CONTRACT.md", "package.json", "preview.js", "icons/icon.svg", "icons/icon-128.svg"}


def files():
    for path in sorted(EXT.rglob("*")):
        name = path.relative_to(EXT).as_posix()
        hidden = any(part == "node_modules" or part.startswith(".") for part in name.split("/"))
        if path.is_file() and not hidden and path.suffix != ".ts" and name not in LEFT_OUT:
            yield name


def build(out):
    subprocess.run(["node", str(EXT.parent / "scripts" / "build.mjs")], check=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zipped:
        for name in files():
            if name == "manifest.json":
                manifest = json.loads((EXT / name).read_text(encoding="utf-8"))
                manifest.pop("key", None)
                zipped.writestr(name, json.dumps(manifest, indent=2) + "\n")
            else:
                zipped.write(EXT / name, name)


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "better-code-review.zip"
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    build(out)
    print(out)
