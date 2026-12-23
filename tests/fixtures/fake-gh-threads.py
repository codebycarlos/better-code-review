"""A stand-in for `gh` that keeps a pull request in $FAKE_GH_DIR/state.json and answers the GraphQL calls of shared/adding.py.

state: viewer, state, head, page (threads per page), files {"sha:path": text}, reviews [{id, state, body}], threads [{id, path, line,
body, review}], writes [the mutations GitHub was asked for], faults [{"at": n, "kind": ...}], where n counts the comment mutations
from 1. Fault kinds: lost (made, then an error answer), 500 (not made), rate, retry-after, offdiff, submit (made, then the review is
submitted), delete (made, then the review is deleted), push:<sha> (made, then the head moves), crash (made, then the caller dies)."""
import fcntl
import json
import os
import re
import signal
import sys

ROOT = os.environ["FAKE_GH_DIR"]


def answer(data, status=200, headers="", errors=None):
    body = {"data": data}
    if errors:
        body = {"data": None, "errors": [{"message": errors}]}
    if "-i" in sys.argv:
        sys.stdout.write("HTTP/2.0 %d X\n%s\n" % (status, headers))
    sys.stdout.write(json.dumps(body))
    return 1 if errors or status >= 300 else 0


def run(state, fields):
    query = fields.pop("query")
    writes, reviews, threads = state["writes"], state["reviews"], state["threads"]
    if "reviewThreads" in query:
        if state.get("fail_page") == int(fields.get("after", 0)):
            return answer(None, errors="HTTP 502")
        start, size = int(fields.get("after", 0)), state.get("page", 100)
        nodes = [{"path": t["path"], "line": t["line"], "isOutdated": False, "comments": {"nodes": [{"id": t["id"], "body": t["body"], "lastEditedAt": None}]}}
                 for t in threads[start:start + size]]
        mine = [{"id": r["id"], "body": r["body"], "viewerDidAuthor": True} for r in reviews if r["state"] == "PENDING"]
        page = {"pageInfo": {"hasNextPage": start + size < len(threads), "endCursor": str(start + size)}, "nodes": nodes}
        return answer({"viewer": {"login": state["viewer"]}, "repository": {"pullRequest": {
            "state": state["state"], "headRefOid": state["head"], "reviews": {"nodes": mine}, "reviewThreads": page}}})
    if "node(id:$id)" in query:
        found = [r for r in reviews if r["id"] == fields["id"]]
        node = dict(state=found[0]["state"], body=found[0]["body"], pullRequest={"state": state["state"], "headRefOid": state["head"]}) if found else None
        return answer({"node": node})
    if "object(expression" in query:
        text = state["files"].get(fields["expression"])
        return answer({"repository": {"object": None if text is None else {"text": text, "isTruncated": False}}})
    if "updatePullRequestReview(" in query:
        writes.append("set-body")
        [r for r in reviews if r["id"] == fields["review"]][0]["body"] = fields["body"]
        return answer({"updatePullRequestReview": {"pullRequestReview": {"id": fields["review"]}}})
    if "addPullRequestReviewThread(" in query:
        state["tries"] = state.get("tries", 0) + 1
        fault = next((f["kind"] for f in state["faults"] if f["at"] == state["tries"]), "")
        writes.append("add")
        if fault == "500":
            return answer(None, 502, errors="Something went wrong")
        if fault == "rate":
            return answer(None, 403, errors="You have exceeded a secondary rate limit")
        if fault == "retry-after":
            return answer(None, 403, "Retry-After: 7\n", errors="You have exceeded a secondary rate limit")
        if fault == "offdiff":
            return answer({"addPullRequestReviewThread": {"thread": None}})
        review = [r for r in reviews if r["id"] == fields["review"]]
        if not review or review[0]["state"] != "PENDING":
            return answer(None, errors="Could not add to that review")
        ident = "C%d" % (len(threads) + 1 + state.get("deleted", 0))
        threads.append({"id": ident, "path": fields["path"], "line": int(fields.get("line", 0)), "body": fields["body"], "review": fields["review"]})
        if fault == "lost":
            return answer(None, 502, errors="Something went wrong")
        if fault == "submit":
            review[0]["state"] = "COMMENTED"
        if fault == "delete":
            reviews.remove(review[0])
        if fault.startswith("push:"):
            state["head"] = fault[5:]
        if fault == "crash":
            state["crash"] = True
        return answer({"addPullRequestReviewThread": {"thread": {"id": "T" + ident, "comments": {"nodes": [{"id": ident}]}}}})
    if "addPullRequestReview(" in query:
        writes.append("create-review")
        reviews.append({"id": "PRR_%d" % len(writes), "state": "PENDING", "body": ""})
        return answer({"addPullRequestReview": {"pullRequestReview": {"id": reviews[-1]["id"]}}})
    if "pullRequest(number:$number){id}" in query:
        return answer({"repository": {"pullRequest": {"id": "PR_1"}}})
    writes.append("unknown " + query[:80])
    return answer(None, errors="unknown query")


def main():
    fields = {}
    args = sys.argv[1:]
    for flag, value in zip(args, args[1:]):
        if flag in ("-f", "-F"):
            name, _, text = value.partition("=")
            fields[name] = text
    with open(os.path.join(ROOT, "lock"), "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        path = os.path.join(ROOT, "state.json")
        with open(path) as f:
            state = json.load(f)
        if args[:2] != ["api", "graphql"]:
            state["writes"].append("rest " + " ".join(args)[:80])
            code = 1
        else:
            code = run(state, fields)
        crash = state.pop("crash", False)
        with open(path + ".new", "w") as f:
            json.dump(state, f)
        os.replace(path + ".new", path)
    if crash:
        sys.stdout.flush()
        os.kill(os.getppid(), signal.SIGKILL)
    return code


sys.exit(main())
