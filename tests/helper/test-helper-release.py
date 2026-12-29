"""scripts/helper-release.py and the script it writes. Installs go to a temporary home folder."""
import hashlib
import json
import os
import runpy
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
RELEASE = runpy.run_path(str(ROOT / "scripts" / "helper-release.py"))


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.home = self.folder / "home"
        self.home.mkdir()
        self.tmp = self.folder / "tmp"
        self.tmp.mkdir()
        self.archive, self.script = RELEASE["build"](self.folder / "release")

    def run_script(self, *args, archive=None, script=None, stdin=subprocess.DEVNULL, path=None):
        env = {"HOME": str(self.home), "PATH": path or os.environ["PATH"], "TMPDIR": str(self.tmp),
               "BETTER_CODE_REVIEW_ARCHIVE": str(archive or self.archive)}
        return subprocess.run(["sh", str(script or self.script), *args], env=env, stdin=stdin, capture_output=True, text=True, timeout=120)

    def test_the_list_holds_every_file_the_installer_copies(self):
        found = [p.relative_to(ROOT).as_posix() for folder in ("helper", "format") for p in (ROOT / folder).rglob("*")
                 if p.is_file() and not {"tests", "examples", "adapters", "__pycache__"} & set(p.parts) and p.name != ".DS_Store"]
        providers = [p.relative_to(ROOT).as_posix() for name in ("claude", "codex") for p in (ROOT / "helper" / "adapters" / name).rglob("*")
                     if p.is_file() and not {"tests", "conventions", "__pycache__"} & set(p.parts) and p.name not in ("README.md", "SKILLS.md", ".DS_Store")]
        self.assertEqual(sorted(found + providers + ["LICENSE", "extension/manifest.json", "install", "helper/adapters/README.md"]
                         + ["interface/" + name for name in ("INTERFACE.md", "check_adapter.py", "rules.py", "schema.json")]), sorted(RELEASE["FILES"]))
        with tarfile.open(self.archive) as tar:
            self.assertEqual(tar.getnames(), list(RELEASE["FILES"]))

    def test_the_script_holds_the_checksum_and_the_version(self):
        text = self.script.read_text(encoding="utf-8")
        self.assertIn("SHA256='%s'" % hashlib.sha256(self.archive.read_bytes()).hexdigest(), text)
        self.assertIn("VERSION='%s'" % RELEASE["manifest"]()["version"], text)
        self.assertNotRegex(text, "@[A-Z_0-9]+@")


    def test_install_and_uninstall(self):
        manifest = self.home / (".config/google-chrome" if sys.platform != "darwin" else "Library/Application Support/Google/Chrome")
        manifest = manifest / "NativeMessagingHosts" / "com.better_code_review.helper.json"
        done = self.run_script()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn(RELEASE["extension_id"](), manifest.read_text(encoding="utf-8"))
        done = self.run_script("--extension-id", "p" * 32)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("chrome-extension://%s/" % ("p" * 32), manifest.read_text(encoding="utf-8"))
        done = self.run_script("--uninstall")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("Kept: your reviews, comments and backups", done.stdout)
        self.assertFalse(manifest.exists())
        self.assertFalse((self.home / ".local/share/ai-pr-review/helper").exists())
        self.assertEqual(list(self.tmp.glob("better-code-review.*")), [])


if __name__ == "__main__":
    unittest.main()
