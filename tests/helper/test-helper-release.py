"""scripts/helper-release.py and the script it writes. Installs go to a temporary home folder."""
import hashlib
import os
import pty
import re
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

    def run_script(self, *args, archive=None, script=None, stdin=subprocess.DEVNULL):
        env = {"HOME": str(self.home), "PATH": os.environ["PATH"], "TMPDIR": str(self.tmp),
               "BETTER_CODE_REVIEW_ARCHIVE": str(archive or self.archive)}
        return subprocess.run(["sh", str(script or self.script), *args], env=env, stdin=stdin, capture_output=True, text=True, timeout=120)

    def test_the_list_holds_every_file_the_installer_copies(self):
        found = [p.relative_to(ROOT).as_posix() for folder in ("helper", "format") for p in (ROOT / folder).rglob("*")
                 if p.is_file() and not {"tests", "examples", "__pycache__"} & set(p.parts) and p.name != ".DS_Store"]
        providers = [p.relative_to(ROOT).as_posix() for name in ("claude", "codex") for p in (ROOT / "providers" / name).rglob("*")
                     if p.is_file() and not {"tests", "conventions", "__pycache__"} & set(p.parts) and p.name not in ("README.md", "SKILLS.md", ".DS_Store")]
        self.assertEqual(sorted(found + providers + ["LICENSE", "extension/manifest.json", "install"]), sorted(RELEASE["FILES"]))
        with tarfile.open(self.archive) as tar:
            self.assertEqual(tar.getnames(), list(RELEASE["FILES"]))

    def test_the_script_holds_the_checksum_and_the_version(self):
        text = self.script.read_text(encoding="utf-8")
        self.assertIn("SHA256='%s'" % hashlib.sha256(self.archive.read_bytes()).hexdigest(), text)
        self.assertIn("VERSION='%s'" % RELEASE["manifest"]()["version"], text)
        self.assertNotRegex(text, "@[A-Z_0-9]+@")

    def test_the_extension_knows_the_id_the_key_gives(self):
        source = (ROOT / "extension" / "lib" / "protocol.ts").read_text(encoding="utf-8")
        if not re.search("const STORE_ID = '[a-p]", source):
            self.assertIn("const KEY_ID = '%s';" % RELEASE["extension_id"](), source)

    def test_install_and_uninstall(self):
        manifest = self.home / (".config/google-chrome" if sys.platform != "darwin" else "Library/Application Support/Google/Chrome")
        manifest = manifest / "NativeMessagingHosts" / "com.ai_pr_review.helper.json"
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

    def test_the_ai_chosen_is_connected_updated_and_removed(self):
        folder = self.home / (".config/google-chrome" if sys.platform != "darwin" else "Library/Application Support/Google/Chrome") / "NativeMessagingHosts"
        for name in ("claude", "codex"):
            with self.subTest(name):
                manifest, launcher = folder / ("com.better_code_review.%s.json" % name), self.home / ".local/share/better-code-review" / name / "host"
                done = self.run_script("--ai", name, "--extension-id", "p" * 32)
                self.assertEqual(done.returncode, 0, done.stderr)
                self.assertIn("chrome-extension://%s/" % ("p" * 32), manifest.read_text(encoding="utf-8"))
                self.assertTrue(launcher.is_file())
                launcher.unlink()
                done = self.run_script()
                self.assertEqual(done.returncode, 0, done.stderr)
                self.assertTrue(launcher.is_file(), "an update renews it without being told which")
                done = self.run_script("--uninstall")
                self.assertEqual(done.returncode, 0, done.stderr)
                self.assertFalse(manifest.exists() or launcher.exists())

    def test_an_ai_connected_another_way_is_left_alone(self):
        launcher = self.home / ".local/share/better-code-review/claude/host"
        launcher.parent.mkdir(parents=True)
        launcher.write_text("mine", encoding="utf-8")
        self.assertEqual(self.run_script("--ai", "none").returncode, 0)
        self.assertEqual(self.run_script("--uninstall").returncode, 0)
        self.assertEqual(launcher.read_text(encoding="utf-8"), "mine")

    def test_in_a_terminal_it_asks_which_ai(self):
        ours, theirs = pty.openpty()
        self.addCleanup(os.close, ours)
        os.write(ours, b"9\n2\n")
        try:
            done = self.run_script(stdin=theirs)
        finally:
            os.close(theirs)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("Which AI should Better Code Review use?", done.stderr)
        self.assertTrue((self.home / ".local/share/better-code-review/codex/host").is_file())

    def test_a_changed_archive_is_not_used(self):
        changed = self.folder / "changed.tar.gz"
        changed.write_bytes(self.archive.read_bytes() + b"x")
        done = self.run_script(archive=changed)
        self.assertEqual(done.returncode, 1)
        self.assertIn("does not match this release", done.stderr)
        self.assertEqual(list(self.home.iterdir()), [])
        self.assertEqual(list(self.tmp.iterdir()), [])

    def test_an_unknown_argument_changes_nothing(self):
        self.assertEqual(self.run_script("--extension-id").returncode, 2)
        self.assertEqual(self.run_script("--nope").returncode, 2)
        self.assertEqual(self.run_script("--ai", "other").returncode, 2)
        self.assertEqual(list(self.home.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
