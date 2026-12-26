"""The extension specs remove every temp folder they make: none calls mkdtempSync itself, and tests/browser/tmp.ts sweeps what it hands out."""
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

SPECS = Path(__file__).resolve().parent.parent / "browser"
NODE = shutil.which("node")


def makes_its_own_folder(path):
    return path.name != "tmp.ts" and re.search(r"mkdtempSync\(", path.read_text()) is not None


class TestSpecsCleanUp(unittest.TestCase):
    def test_no_spec_makes_a_temp_folder_by_itself(self):
        found = [p.name for p in sorted(SPECS.glob("*.ts")) if makes_its_own_folder(p)]
        self.assertEqual(found, [], "use tmp.mk('prr-name-') from tests/browser/tmp.ts, which removes the folder when the process ends")

    @unittest.skipUnless(NODE, "node is not installed")
    def test_tmp_removes_its_folders_when_the_process_ends(self):
        script = "const t=require(process.argv[1]);for(const p of ['prr-a-','prr-b-'])console.log(t.mk(p));"
        marker = tempfile.mkdtemp(prefix="prr-check-")
        try:
            out = subprocess.run([NODE, "-e", script, str(SPECS / "tmp.ts")], capture_output=True, text=True, timeout=30, env={"TMPDIR": marker, "PATH": "/usr/bin:/bin"})
            self.assertEqual(out.returncode, 0, out.stderr)
            made = out.stdout.split()
            self.assertEqual(len(made), 2)
            self.assertEqual([p for p in made if Path(p).exists()], [])
            self.assertEqual(list(Path(marker).iterdir()), [])
        finally:
            shutil.rmtree(marker, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
