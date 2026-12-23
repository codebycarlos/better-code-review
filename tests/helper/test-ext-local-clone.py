"""Finding a repository's clone in the home folder, wherever it is kept."""
import os
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "helper" / "ops"))
import local_clone  # noqa: E402


class Find(unittest.TestCase):
    def setUp(self):
        held = tempfile.TemporaryDirectory(prefix="prr-clone-")
        self.addCleanup(held.cleanup)
        self.home = pathlib.Path(held.name).resolve()
        env = mock.patch.dict(os.environ, {"HOME": str(self.home)})
        env.start()
        self.addCleanup(env.stop)

    def clone(self, at, name="acme/widgets"):
        git = self.home / at / ".git"
        git.mkdir(parents=True)
        (git / "config").write_text('[remote "origin"]\n\turl = git@github.com:%s.git\n' % name)
        (git / "HEAD").write_text("ref: refs/heads/main\n")
        return str(self.home / at)

    def find(self, **more):
        return local_clone.find("acme", "widgets", **more)

    def test_a_clone_is_found_wherever_it_is_kept(self):
        for at in ("widgets", "Projects/widgets", "work/client/widgets", "src/github.com/acme/widgets", "Code/umbrella/widgets"):
            with self.subTest(at):
                made = self.clone(at)
                self.assertEqual(self.find(), made)
                os.rename(made, str(self.home / ".gone-") + at.replace("/", "-"))

    def test_a_clone_inside_another_clone_is_found_but_source_folders_are_not_read(self):
        self.clone("Code/umbrella", "acme/umbrella")
        deep = self.clone("Code/umbrella/packages/widgets")
        self.assertIsNone(self.find())
        self.assertEqual(self.find(code_folder=os.path.dirname(deep)), deep)
        near = self.clone("Code/umbrella/widgets")
        self.assertEqual(self.find(), near)

    def test_the_code_folder_comes_first(self):
        first, other = self.clone("a/widgets"), self.clone("z/deep/widgets")
        self.assertEqual(self.find(), first)
        self.assertEqual(self.find(code_folder="~/z"), other)
        self.assertEqual(self.find(code_folder="~/missing"), first)

    def test_a_private_folder_is_read_only_when_it_is_the_code_folder(self):
        made = self.clone("Documents/GitHub/widgets")
        with mock.patch.object(local_clone, "PRIVATE", ("Documents",)):
            self.assertIsNone(self.find())
            self.assertEqual(self.find(code_folder="~/Documents/GitHub"), made)

    def test_a_home_folder_that_is_a_checkout_itself_is_still_searched(self):
        self.clone(".", "acme/dotfiles")
        made = self.clone("work/client/widgets")
        self.assertEqual(self.find(), made)


if __name__ == "__main__":
    unittest.main()
