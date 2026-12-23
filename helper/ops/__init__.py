"""Shared parts of the helper's requests: the error type, the reviews folder and the safe way to read it.

Each module in this folder holds the requests of one job and exports OPS, a dict of request name to function.
host.py collects them. A request function takes the message dict and returns a dict of reply fields,
or raises HostError(state, detail). The messages are in extension/CONTRACT.md.
"""
import importlib
import json
import os
import re

PROTOCOL = 2
RUN_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
SHA = re.compile(r"^[0-9a-f]{40}$")


class HostError(Exception):
    def __init__(self, state, detail=""):
        Exception.__init__(self, state)
        self.state, self.detail = state, str(detail)


def review_store():
    from ops import store
    return store


def clones():
    """local_clone.py. Not named after it: importing a submodule replaces a package attribute of the same name."""
    return importlib.import_module("ops.local_clone")


def reviews_dir():
    return str(review_store().reviews_folder())


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def review_path(review_id):
    """A review's file, or HostError('review-missing'). The id must be a plain name directly under the reviews folder."""
    if not isinstance(review_id, str) or not RUN_ID.fullmatch(review_id) or ".." in review_id:
        raise HostError("review-missing", review_id if isinstance(review_id, str) else "")
    path = os.path.join(os.path.realpath(reviews_dir()), review_id + ".json")
    if os.path.islink(path) or not os.path.isfile(path):
        raise HostError("review-missing", review_id)
    return path


def review_id_of(path):
    return os.path.basename(path)[:-5]


def read_report(path):
    try:
        return review_store().read_review(path)
    except review_store().ReviewError as err:
        raise HostError("review-unreadable", str(err)[:150])
