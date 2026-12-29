"""Open in editor: the helper finds your copies of a repository by their git remotes."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "helper"))
from ops import checkouts  # noqa: E402

ASKED = {"caller": "github", "owner": "Acme", "repo": "widgets", "pr": 1}


class TestCheckouts(unittest.TestCase):
    def test_none_one_and_several_copies_are_found(self):
        with tempfile.TemporaryDirectory() as home, mock.patch.dict(os.environ, {"HOME": home}):
            def clone(path, url):
                (Path(home, path, ".git")).mkdir(parents=True)
                Path(home, path, ".git", "config").write_text('[remote "origin"]\n\turl = %s\n' % url)
                return str(Path(home, path))
            clone("code/widgets-extra", "https://github.com/acme/widgets-extra.git")
            clone("code/node_modules/widgets", "https://github.com/acme/widgets.git")
            self.assertEqual([], checkouts.find_checkouts(ASKED)["folders"])
            one = clone("code/umbrella/widgets", "git@github.com:acme/widgets.git")
            self.assertEqual([one], checkouts.find_checkouts(ASKED)["folders"])
            os.rename(one, one + "-moved")      # the kept answer is checked before it is used
            two = clone("widgets", "https://github.com/acme/widgets")
            self.assertEqual([two, one + "-moved"], checkouts.find_checkouts(ASKED)["folders"])


if __name__ == "__main__":
    unittest.main()
