"""The viewer's own pending review comments, through gh: read them, edit one, delete one. Nothing here adds or submits.

A comment the AI review added holds a hidden mark: <!-- pr-review:1 review=ID finding=ID match=KEY -->. The last one wins.
An edit keeps it. A mark with another version is named, and its comment is never edited or deleted.
"""
import json
import re
import subprocess

VERSION = 1
SAFE = re.compile(r"^[A-Za-z0-9._:/#@+-]{1,120}$")
MARK = re.compile(r"<!--[ \t]*pr-review:(\d+)((?:[ \t]+[a-z_]+=[^\s>]+)+)[ \t]*-->", re.ASCII)
REVIEWS = ".[] | {id: .id, node_id: .node_id, state: .state, user: .user.login}"
COMMENTS = ".[] | {id: .id, node_id: .node_id, path: .path, line: .line, start_line: .start_line, side: .side, body: .body, user: .user.login}"
ONE = """query($id:ID!){viewer{login} node(id:$id){... on PullRequestReviewComment{body author{login} pullRequestReview{state} pullRequest{number repository{nameWithOwner}}}}}"""
EDIT = """mutation($id:ID!,$body:String!){updatePullRequestReviewComment(input:{pullRequestReviewCommentId:$id,body:$body}){clientMutationId}}"""
DELETE = """mutation($id:ID!){deletePullRequestReviewComment(input:{id:$id}){clientMutationId}}"""


class GitHubError(Exception):
    pass


def gh(args, stdin=None):
    try:
        ran = subprocess.run(["gh"] + args, input=None if stdin is None else stdin.encode("utf-8"), stdin=subprocess.DEVNULL if stdin is None else None,
                             capture_output=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired) as err:
        raise GitHubError("cannot run gh: %s" % err)
    if ran.returncode != 0:
        raise GitHubError((ran.stderr.decode("utf-8", "replace") or "gh failed").strip().splitlines()[0][:200])
    return ran.stdout.decode("utf-8", "replace").replace("\r\n", "\n")


def rows(path, jq):
    out = []
    for line in gh(["api", "--paginate", path, "--jq", jq]).splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            out.append(row)
    return out


def strip_marker(body):
    return MARK.sub("", body or "").rstrip()


def parse_marker(body):
    """{version, review, finding, match?} of the last mark of this version, or None."""
    found = None
    for hit in MARK.finditer(body or ""):
        if int(hit.group(1)) != VERSION:
            continue
        fields = dict(part.split("=", 1) for part in hit.group(2).split())
        found = dict({k: v for k, v in fields.items() if k in ("review", "finding", "match")}, version=VERSION)
    if not found or not all(SAFE.fullmatch(found.get(k, "")) for k in ("review", "finding")):
        return None
    if "match" in found and not SAFE.fullmatch(found["match"]):
        return None
    return found


def read_viewer():
    login = gh(["api", "user", "--jq", ".login"]).strip()
    if not login:
        raise GitHubError("Cannot tell who is signed in to gh, so nothing was read.")
    return login


def read_reviews(slug, pr):
    return rows("repos/%s/pulls/%s/reviews" % (slug, pr), REVIEWS)


def read_pending(slug, pr):
    """{viewer, review {id, node_id} or None, comments}: the viewer's own pending review. Each comment has its mark apart from its body."""
    viewer = read_viewer()
    mine = [r for r in read_reviews(slug, pr) if r.get("state") == "PENDING" and r.get("user") == viewer]
    if not mine:
        return {"viewer": viewer, "review": None, "comments": []}
    review = {"id": mine[0].get("id"), "node_id": mine[0].get("node_id")}
    comments = []
    for row in rows("repos/%s/pulls/%s/reviews/%s/comments" % (slug, pr, review["id"]), COMMENTS):
        body = row.get("body") or ""
        comments.append(dict(row, body=strip_marker(body), marker=parse_marker(body)))
    return {"viewer": viewer, "review": review, "comments": comments}


def graphql(query, **fields):
    args = ["api", "graphql", "-f", "query=" + query]
    for name, value in fields.items():
        args += ["-f", "%s=%s" % (name, value)]
    return json.loads(gh(args) or "{}")


def read_own(node_id):
    """The body of one comment, only when it is the viewer's own and still pending."""
    data = graphql(ONE, id=node_id).get("data") or {}
    node = data.get("node") or {}
    mine = (node.get("author") or {}).get("login") == (data.get("viewer") or {}).get("login")
    if not node or not mine or (node.get("pullRequestReview") or {}).get("state") != "PENDING":
        raise GitHubError("Only your own pending comments can be changed.")
    body = node.get("body") or ""
    if any(int(hit.group(1)) != VERSION for hit in MARK.finditer(body)):
        raise GitHubError("This comment was added by a newer version, so it is left as it is.")
    return body


def closed(text):
    """The text with a code block left open closed, so that a mark added after it stays hidden."""
    fence = ""
    for line in text.split("\n"):
        hit = re.match(r" {0,3}(`{3,}|~{3,})(.*)", line)
        if not hit:
            continue
        if not fence:
            fence = hit.group(1)
        elif hit.group(1).startswith(fence) and not hit.group(2).strip():
            fence = ""
    return text + "\n" + fence if fence else text


def edit_comment(node_id, text, still=lambda body: True):
    """Replaces the words of one comment and keeps its mark. False, with nothing written, when `still`
    says the words read just now are no longer the ones to replace."""
    old = read_own(node_id)
    if not still(strip_marker(old)):
        return False
    marks = [hit.group(0) for hit in MARK.finditer(old)]
    body = closed(strip_marker(text)) + "\n\n" + marks[-1] if marks else strip_marker(text)
    graphql(EDIT, id=node_id, body=body)
    return True


def delete_comment(node_id, unchanged=lambda body: True):
    """Deletes one comment, unless `unchanged` says the words read just now are not the ones to delete."""
    if not unchanged(strip_marker(read_own(node_id))):
        return False
    graphql(DELETE, id=node_id)
    return True
