#!/usr/bin/env python3
"""Builds the extension zip: python3 scripts/package.py [--keep-key] [out.zip]

For the Chrome Web Store the manifest goes in without "key", which the store refuses on the first upload.
The release zip keeps it, so a copy loaded unpacked has the ID the helper expects."""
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


def build(out, keep_key=False):
    subprocess.run(["node", str(EXT.parent / "scripts" / "build.mjs")], check=True)
    subprocess.run([sys.executable, str(EXT.parent / "scripts" / "make-pages.py")], check=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zipped:
        for name in files():
            if name == "manifest.json" and not keep_key:
                manifest = json.loads((EXT / name).read_text(encoding="utf-8"))
                manifest.pop("key", None)
                zipped.writestr(name, json.dumps(manifest, indent=2) + "\n")
            else:
                zipped.write(EXT / name, name)
        zipped.write(EXT.parent / "LICENSE", "LICENSE")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--keep-key"]
    out = args[0] if args else "better-code-review.zip"
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    build(out, "--keep-key" in sys.argv)
    print(out)
