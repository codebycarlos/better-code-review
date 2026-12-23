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
ONE = """query($id:ID!){viewer{login} node(id:$id){... on PullRequestReviewComment{body author{login} pullRequestReview{state}}}}"""
EDIT = """mutation($id:ID!,$body:String!){updatePullRequestReviewComment(input:{pullRequestReviewCommentId:$id,body:$body}){clientMutationId}}"""
DELETE = """mutation($id:ID!){deletePullRequestReviewComment(input:{id:$id}){clientMutationId}}"""


class GitHubError(Exception):
    pass


def gh(args, stdin=None):
    try:
        ran = subprocess.run(["gh"] + args, input=stdin, stdin=subprocess.DEVNULL if stdin is None else None,
                             capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired) as err:
        raise GitHubError("cannot run gh: %s" % err)
    if ran.returncode != 0:
        raise GitHubError((ran.stderr or "gh failed").strip().splitlines()[0][:200])
    return ran.stdout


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


def edit_comment(node_id, text):
    """Replaces the words of one comment and keeps its mark."""
    old = read_own(node_id)
    marks = [hit.group(0) for hit in MARK.finditer(old)]
    body = strip_marker(text) + ("\n\n" + marks[-1] if marks else "")
    graphql(EDIT, id=node_id, body=body)


def delete_comment(node_id):
    read_own(node_id)
    graphql(DELETE, id=node_id)
