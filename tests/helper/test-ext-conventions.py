"""Run: python3 tests/helper/test-ext-conventions.py. A throwaway HOME."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "helper"))

from ops import conventions  # noqa: E402


class Preferences(unittest.TestCase):
    def test_reviews_of_the_sample_providers_are_counted(self):
        with tempfile.TemporaryDirectory() as home, mock.patch.dict(os.environ, {"HOME": home}):
            for provider, name in (("claude", "acme:app:12:ab"), ("codex", "codex-0123456789ab")):
                folder = Path(home, ".local/share/better-code-review", provider, "reviews")
                folder.mkdir(parents=True)
                (folder / (name + ".json")).write_text(json.dumps({
                    "format": 1, "id": name, "pr": "https://github.com/acme/%s/pull/12" % provider, "head_sha": "4f1c2ab" + "0" * 33,
                    "created_at": "2026-01-15T10:30:00Z", "state": "done", "findings": [],
                    "conventions": {"state": "used", "count": 2}}))
            said = conventions.conventions({"caller": "extension"})
        self.assertEqual({"acme/claude", "acme/codex"}, {r["repo"] for r in said["repos"]})


if __name__ == "__main__":
    unittest.main()
