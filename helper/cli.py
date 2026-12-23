#!/usr/bin/env python3
"""The extension's own command: ai-pr-review reply save <comment id>, with the draft on standard input.

It saves a draft for the extension to show beside the comment. It only reads GitHub and posts nothing. The pull request is
found from the comment id, in the repository of the current folder or the one named with --repo owner/repo.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from ops import github_comments as gc, replies, start  # noqa: E402

USAGE = "usage: ai-pr-review reply save <comment id> [--repo owner/repo]   (the draft on standard input)"
URL = re.compile(r"/repos/([^/]+)/([^/]+)/(?:pulls|issues)/(\d+)$")


class Stop(Exception):
    pass


def lookup(repo, comment):
    """(owner/repo, pr, node id) of a review comment, or of a comment with no line."""
    error = ""
    for kind, field in (("pulls", "pull_request_url"), ("issues", "issue_url")):
        try:
            data = json.loads(gc.gh(["api", "repos/%s/%s/comments/%s" % (repo, kind, comment)]))
            hit = URL.search(data[field])
            owner, name, number = hit.groups()
            start.target({"owner": owner, "repo": name, "pr": number})
            if not gc.SAFE.fullmatch(data["node_id"].replace("=", "")):
                raise ValueError("node id")
            return "%s/%s" % (owner, name), int(number), data["node_id"]
        except gc.GitHubError as err:
            error = str(err)
            if "HTTP 404" not in error:
                break
        except Exception:
            error = "GitHub gave no readable answer"
            break
    raise Stop("Comment %s could not be read, so nothing was saved. Run this inside the repository, or add --repo. (%s)"
               % (comment, error[:120]))


def repo_named(args):
    """(the repository to ask, the arguments left)."""
    if "--repo" not in args:
        return "{owner}/{repo}", args
    at = args.index("--repo")
    value = "".join(args[at + 1:at + 2])
    owner, _, name = value.partition("/")
    named = bool(start.NAME.fullmatch(owner) and start.REPO.fullmatch(name))
    if not named:
        raise Stop(USAGE)
    return value, args[:at] + args[at + 2:]


def save(args):
    repo, args = repo_named(args)
    numbered = bool(re.fullmatch(r"[0-9]{1,15}", " ".join(args)))
    if not numbered:
        raise Stop(USAGE)
    if sys.stdin.isatty():
        raise Stop(USAGE)
    text = replies.clean_text(sys.stdin.buffer.read(4 * replies.TEXT_MAX + 1).decode("utf-8", "replace"))
    if not text:
        raise Stop("The draft is empty or longer than %d characters, so nothing was saved." % replies.TEXT_MAX)
    slug, pr, node = lookup(repo, args[0])
    replies.save_draft(slug, pr, node, text)
    return "Draft saved for comment %s on %s #%d. Nothing was posted." % (args[0], slug, pr)


def main(argv):
    os.umask(0o077)
    if argv[:2] != ["reply", "save"]:
        print(USAGE, file=sys.stderr)
        return 2
    try:
        print(save(argv[2:]))
    except (Stop, OSError) as err:
        print(str(err), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
