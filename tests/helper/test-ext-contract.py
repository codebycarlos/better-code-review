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
import check_review  # noqa: E402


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

    def test_a_newer_extension_is_told_to_run_the_installer(self):
        reply = talk({"v": 3, "op": "hello"})
        self.assertEqual((reply["ok"], reply["state"], reply["v"]), (False, "protocol", 2))
        self.assertTrue(reply["detail"].endswith("Run ./install in the extension folder, then reload this extension on chrome://extensions."), reply["detail"])

    def test_an_older_extension_is_told_to_install_and_then_reload(self):
        for sent in (1, 0):
            reply = talk({"v": sent, "op": "hello"})
            self.assertEqual(reply["state"], "protocol")
            self.assertIn("Run ./install in the extension folder, then reload this extension on chrome://extensions.", reply["detail"])

    def test_a_missing_version_is_told_to_install_and_then_reload(self):
        for msg in ({"op": "hello"}, {"v": True, "op": "hello"}, {"v": "2", "op": "hello"}):
            self.assertIn("Run ./install in the extension folder, then reload this extension on chrome://extensions.", talk(msg)["detail"], msg)

class TestCutLists(unittest.TestCase):
    def test_a_long_text_past_a_list_limit_is_cut_with_the_list(self):
        finding = {"id": "f", "path": "a.ts", "line": 1, "title": "T", "body": "B"}
        findings = [dict(finding, id="f%d" % n) for n in range(1001)]
        findings[-1]["title"] = "x" * 201
        checks = [{"name": "c%d" % n, "state": "ran"} for n in range(51)]
        checks[-1]["name"] = "x" * 61
        review = {"format": 1, "id": "one", "pr": "https://github.com/acme/widgets/pull/7", "head_sha": "a" * 40,
                  "created_at": "2026-12-20T10:00:00Z", "state": "done", "findings": findings, "checks": checks}
        shown, _ = check_review.shown(review)
        self.assertEqual((len(shown["findings"]), len(shown["checks"])), (1000, 50))



if __name__ == "__main__":
    unittest.main()
