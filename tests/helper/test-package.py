"""The store zip holds what the extension runs on and nothing else."""
import json
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent


class Package(unittest.TestCase):
    def test_no_key_no_development_files_and_every_named_file(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / "out.zip"
            subprocess.run([sys.executable, str(ROOT / "scripts" / "package.py"), str(out)], check=True, capture_output=True)
            with zipfile.ZipFile(out) as zipped:
                names = set(zipped.namelist())
                manifest = json.loads(zipped.read("manifest.json"))
        self.assertNotIn("key", manifest)
        self.assertIn("LICENSE", names)
        self.assertFalse(names & {"CONTRACT.md", "package.json", "preview.js", "icons/icon.svg"})
        scripts = [name for entry in manifest["content_scripts"] for name in entry["js"] + entry.get("css", [])]
        for name in scripts + list(manifest["icons"].values()) + ["sw.js", "consent/consent.html", "options/options.html", "panel/panel.html"]:
            self.assertIn(name, names)


if __name__ == "__main__":
    unittest.main()
