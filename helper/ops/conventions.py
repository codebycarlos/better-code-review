"""The `conventions` request: what the newest reviews said about each repository's conventions.

The extension never looks for conventions itself: it only repeats what a review file says. For the extension's own pages."""
import re

from ops import HostError, start, store

MOST = 5
# a sample provider's review ids may hold ":", which the helper's own never do
ANY_NAME = re.compile(r"[^.].*")


def conventions(msg):
    if msg.get("caller") not in CALLERS["conventions"]:
        raise HostError("not-allowed", "conventions is not open to this caller.")
    newest = {}
    for path in [p for folder in store.review_folders() for p in store.files(folder, ANY_NAME)]:
        try:
            data = store.load(path)
        except store.ReviewError:
            continue
        said = data.get("conventions")
        if not said or data["state"] not in ("done", "failed"):
            continue
        repo = "/".join(store.URL.match(data["pr"]).groups()[:2])
        held = newest.get(repo.lower())
        if not held or data["created_at"] > held["created_at"]:
            newest[repo.lower()] = {"repo": repo, "created_at": data["created_at"], "state": said["state"],
                                    "count": said.get("count"), "note": said.get("note", "")}
    return {"repos": sorted(newest.values(), key=lambda r: r["created_at"], reverse=True)[:MOST], "running": start.running_count()}


OPS = {"conventions": conventions}
CALLERS = {"conventions": ("extension",)}
