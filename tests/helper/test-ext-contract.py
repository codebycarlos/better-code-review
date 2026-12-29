"""The extension, the helper and the CLI agree on versions: hello reports the plugin version, and a contract mismatch says what to do."""
import json
import re
import struct
import subprocess
import sys
import unittest
from pathlib import Path

PLUGIN = Path(__file__).resolve().parent.parent.parent
HOST = PLUGIN / "helper" / "host.py"


def talk(message):
    data = json.dumps(message).encode()
    done = subprocess.run([sys.executable, "-I", str(HOST)], input=struct.pack("<I", len(data)) + data, capture_output=True, timeout=30)
    size = struct.unpack("<I", done.stdout[:4])[0]
    return json.loads(done.stdout[4:4 + size])


sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "format"))


class TestHelloVersion(unittest.TestCase):
    def test_hello_reports_the_version_of_the_extension(self):
        want = json.loads((PLUGIN / "extension" / "manifest.json").read_text())["version"]
        reply = talk({"v": 2, "op": "hello"})
        self.assertTrue(want)
        self.assertEqual((reply["extension_version"], reply["host_version"]), (want, want))

    def test_the_install_check_reads_that_field(self):
        self.assertIn('reply.get("host_version"', (PLUGIN / "install").read_text())


class TestContractVersion(unittest.TestCase):
    def test_all_three_places_name_the_same_version(self):
        js = int(re.search(r"version:\s*(\d+)", (PLUGIN / "extension" / "lib" / "protocol.js").read_text()).group(1))
        py = int(re.search(r"PROTOCOL\s*=\s*(\d+)", (PLUGIN / "helper" / "ops" / "__init__.py").read_text()).group(1))
        title = int(re.search(r"contract, version (\d+)", (PLUGIN / "extension" / "CONTRACT.md").read_text()).group(1))
        self.assertEqual((js, py), (title, title))
        self.assertNotIn('"v": 2', (PLUGIN / "install").read_text())

    def test_a_newer_extension_is_told_to_run_the_installer(self):
        reply = talk({"v": 3, "op": "hello"})
        self.assertEqual((reply["ok"], reply["state"], reply["v"]), (False, "protocol", 2))
        self.assertEqual(reply["detail"], "This needs a newer helper. To update it, open Preferences, then Helper.")


if __name__ == "__main__":
    unittest.main()
