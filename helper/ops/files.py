"""Every changed file of a pull request with the viewer's own Viewed mark: pr_files. It only reads.

The page holds only the files GitHub has drawn, so a count needs this list. It is all or nothing: a list that could not be
read to its end is `unavailable`, never a short list.
"""
from ops import comments as pending_ops
from ops import github_comments as gc
from ops import HostError, threads

CALLERS = {"pr_files": ("github", "extension")}
FILES = """query($owner:String!,$repo:String!,$pr:Int!,$after:String){repository(owner:$owner,name:$repo){pullRequest(number:$pr){
headRefOid files(first:100,after:$after){totalCount pageInfo{hasNextPage endCursor} nodes{path viewerViewedState additions deletions}}}}}"""
# GitHub says DISMISSED for a file that changed after it was marked as viewed
STATES = {"VIEWED": "viewed", "UNVIEWED": "unviewed", "DISMISSED": "changed"}


def read_files(slug, pr):
    """{head, files} in GitHub's order. Raises GitHubError when the list is not whole."""
    head, total, files = None, 0, {}
    for _, pull, nodes in threads.pages(FILES, slug, pr, "files"):
        if head not in (None, pull.get("headRefOid")):
            raise gc.GitHubError("The pull request changed while its files were read.")
        head, total = pull.get("headRefOid"), pull["files"].get("totalCount")
        for node in nodes or []:
            files[node["path"]] = {"path": node["path"], "state": STATES[node["viewerViewedState"]],
                                   "additions": node.get("additions") or 0, "deletions": node.get("deletions") or 0}
    if len(files) != total:
        raise gc.GitHubError("GitHub did not return every file.")
    return {"head": head or "", "files": list(files.values())}


def pr_files(msg):
    if not isinstance(msg, dict) or msg.get("caller") not in CALLERS["pr_files"]:
        raise HostError("not-allowed", "pr_files is not open to this caller.")
    slug, pr = pending_ops.target(msg)
    try:
        return read_files(slug, pr)
    except Exception as err:   # no gh, not signed in, offline, or a list that is not whole
        return {"unavailable": ("%s: %s" % (type(err).__name__, err))[:200]}


OPS = {"pr_files": pr_files}
