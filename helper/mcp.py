"""The helper's `mcp` mode: a stdio MCP server (stdlib only) for your own AI agent.

It gives the agent what you can do in the extension, one comment at a time: read comments with their status and
draft; set a status and what should change; resolve or reopen a conversation on GitHub; write a draft. The tools are this fixed
list.
"""
import json
import os
import re
import sys

from ops import HostError, numbers, shared, threads
from ops import github_comments as gc

NAME = "better-code-review"
PROTOCOLS = ("2025-06-18", "2025-03-26", "2024-11-05")
LINE_MAX = 1024 * 1024
INSTRUCTIONS = ("On a pending comment of the user's "
                "marked improve (shown to them as Needs rewording), `change_request` is what the user says should change: follow it with update_pending_comment. "
                "The user may name comments by number, such as \"#1 - address, 2 - reword\": match them to `number` in list_comments, "
                "and write them to the user as #1. Never put such a number in a draft or a comment: only the user sees it, and GitHub links #1 to an issue. "
                "They may also paste a comment's link: the owner, repo and pr are in it, and the whole link works as `id`.")

PR = {"owner": {"type": "string"}, "repo": {"type": "string"}, "pr": {"type": "integer"}}
ID = dict(PR, id={"type": ["string", "integer"], "description": "The comment's id from list_comments, its number, such as 2 or \"#2\", or its link on GitHub."})

LAST = {"type": "integer", "description": "last_comment_id from your latest read of this comment."}
VERSION = {"type": ["string", "null"], "description": "draft_version from your latest read, null when there was none."}


def tool(name, description, properties, required):
    return {"name": name, "description": description,
            "inputSchema": {"type": "object", "properties": properties, "required": required, "additionalProperties": False}}


TOOLS = [
    tool("list_comments", "Every comment of a pull request with its status and unsent draft.", PR, list(PR)),
    tool("get_comment", "One comment with its status, unsent draft and diff hunk.", ID, list(ID)),
    tool("set_status", "Sets one comment's status, which only the user and you see. Nothing changes on GitHub. A pending comment of the user's is draft, "
         "improve (Needs rewording) or ready; a submitted one is none (Open) or addressed. On a pending comment of the user's, "
         "`change_request` also sets what should change (empty clears it), one line for each annotation: "
         "- \"words copied from the comment\": what should change. Only when they ask.",
         dict(ID, status={"type": "string", "enum": ["none", "draft", "improve", "ready", "addressed"]}, last_comment_id=LAST,
              change_request={"type": "string"}),
         list(ID) + ["status", "last_comment_id"]),
    tool("set_resolved", "Resolves (true) or reopens (false) one conversation on GitHub straight away. Everyone can see it.",
         dict(ID, resolved={"type": "boolean"}, last_comment_id=LAST), list(ID) + ["resolved", "last_comment_id"]),
    tool("update_pending_comment", "Rewrites one of the user's own pending comments on GitHub. Only the user sees it until they submit. "
         "Its status stays as it is.", dict(ID, text={"type": "string"},
         body_seen={"type": "string", "description": "The comment's body from your latest read."}), list(ID) + ["text", "body_seen"]),
    tool("write_draft", "Writes the unsent reply draft on one comment (empty removes it). It is not sent.",
         dict(ID, text={"type": "string"}, version=VERSION), list(ID) + ["text", "version"]),
]


class Refused(Exception):
    pass


def github(key):
    """Every comment, numbered. `next` is the next free number, or None with `unnumbered` saying why there are none."""
    try:
        found = threads.read_all("%s/%s" % key[:2], key[2])
    except Exception as err:
        raise Refused("GitHub could not be read: %s" % str(err)[:160])
    try:
        found["next"] = numbers.give(key, found["comments"])
    except (HostError, OSError) as err:
        found["next"], found["unnumbered"] = None, getattr(err, "detail", "") or "The comment numbers could not be saved."
    return found


def kept(key):
    with shared.locked() as base:
        return shared.read(base, key)


def latest(found, comment):
    thread = comment["thread"]
    return max([c["id"] for c in found["comments"] if (c["thread"] == thread if thread else c is comment) and c["id"]] or [0])


def shown(found, comment, entry, hunk=False):
    value = lambda name: (entry.get(name) or {}).get("v")
    out = {"id": comment["node_id"], "mine": comment["mine"], "pending": comment["pending"], "resolved": comment["resolved"],
           "outdated": comment["outdated"], "line": comment["line"], "thread": comment["thread"],
           "status": "resolved" if comment["resolved"] else value("status") or ("draft" if comment["mine"] and comment["pending"] else "none"),
           "last_comment_id": latest(found, comment),
           "draft": value("draft") or "", "draft_version": (entry.get("draft") or {}).get("at"),
           "untrusted_github_text": {"author": comment["author"], "path": comment["path"], "body": comment.get("body", "")}}
    if comment.get("number"):
        out["number"] = comment["number"]
    # the user's own words, so outside the untrusted text
    if comment["mine"] and comment["pending"] and value("status") == "improve" and value("request"):
        out["change_request"] = value("request")
    if hunk and comment.get("hunk"):
        out["untrusted_github_text"]["hunk"] = comment["hunk"]
    return out


LINK = re.compile(r"https://github\.com/([^/\s]+)/([^/\s]+)/pull/([0-9]+)(?:/[^#\s]*)?(?:\?[^#\s]*)?#(discussion_r|r|issuecomment-)([0-9]+)", re.I)


def find(key, found, wanted):
    """The comment with that id, that number or that link."""
    link = LINK.fullmatch(wanted.strip()) if isinstance(wanted, str) else None
    if link:
        owner, repo, pr, kind, number = link.groups()
        if (owner.lower(), repo.lower(), int(pr)) != (key[0].lower(), key[1].lower(), key[2]):
            raise Refused("That link is to a comment on another pull request, %s/%s#%s." % (owner, repo, pr))
        for comment in found["comments"]:
            # general comments and review comments are numbered apart on GitHub
            if comment["id"] == int(number) and bool(comment["thread"]) == (kind.lower() != "issuecomment-"):
                return comment
        raise Refused("The comment in that link is not on this pull request. It may have been deleted.")
    if isinstance(wanted, int) or re.fullmatch(r"#?[0-9]{1,9}", wanted):
        number = int(str(wanted).lstrip("#"))
        if found["next"] is None:
            raise Refused(found["unnumbered"] + " Use the comment's id.")
        for comment in found["comments"]:
            if comment.get("number") == number:
                return comment
        raise Refused(("Comment #%d is no longer on this pull request." if 0 < number < found["next"]
                       else "There is no comment #%d on this pull request.") % number)
    for comment in found["comments"]:
        if comment["node_id"] == wanted:
            return comment
    raise Refused("No comment with that id on this pull request.")


def resolve(thread, wanted):
    """One conversation, resolved or reopened."""
    name = "resolveReviewThread" if wanted else "unresolveReviewThread"
    query = "mutation($id:ID!){%s(input:{threadId:$id}){thread{isResolved}}}" % name
    try:
        data = json.loads(gc.gh(["api", "graphql", "-f", "query=" + query, "-f", "id=" + thread]))
        done = data["data"][name]["thread"]["isResolved"]
    except Exception as err:
        raise Refused("GitHub did not change the conversation: %s" % str(err)[:160])
    if done is not wanted:
        raise Refused("GitHub did not change the conversation.")


def record(base, key, entry, node, name, value):
    old = (entry.get(name) or {}).get("v")
    if old == value:
        return
    shared.log(base, {"pr": "%s/%s#%d" % key, "id": node, "field": name, "old": old, "new": value})
    entry[name] = {"v": value, "at": shared.now(), "by": "agent"}


def change(key, node, edit):
    with shared.locked() as base:
        entries = shared.read(base, key)
        entry = entries.get(node, {})
        edit(base, entry)
        if entry:
            entries[node] = entry
            shared.write(base, key, entries)


def call(name, args):
    spec = next((t for t in TOOLS if t["name"] == name), None)
    if spec is None:
        raise Refused("No such tool.")
    schema = spec["inputSchema"]
    if not isinstance(args, dict) or set(args) - set(schema["properties"]) or set(schema["required"]) - set(args):
        raise Refused("This tool takes: " + ", ".join(schema["properties"]))
    kinds = {"string": str, "integer": int, "boolean": bool, "null": type(None)}
    for field, value in args.items():
        allowed = schema["properties"][field]["type"]
        if field != "pr" and type(value) not in [kinds[k] for k in ([allowed] if isinstance(allowed, str) else allowed)]:
            raise Refused(field + " has the wrong type.")
    key = shared.where(args)
    found = github(key)
    if name == "list_comments":
        entries = kept(key)
        return {"comments": [shown(found, c, entries.get(c["node_id"], {})) for c in found["comments"]]}
    comment = find(key, found, args["id"])
    node = comment["node_id"]
    if name in ("set_status", "set_resolved"):
        if args["last_comment_id"] != latest(found, comment):
            raise Refused("There is a newer reply. Read the comment again.")
    if name == "set_resolved":
        thread, wanted, was = comment["thread"], args["resolved"], comment["resolved"]
        if not thread:
            raise Refused("This comment has no conversation to resolve.")
        if was != wanted:
            resolve(thread, wanted)
            comment["resolved"] = wanted
            with shared.locked() as base:
                shared.log(base, {"pr": "%s/%s#%d" % key, "id": node, "field": "resolved", "old": was, "new": wanted})
    elif name == "update_pending_comment":
        if not (comment["mine"] and comment["pending"]):
            raise Refused("Only your user's own pending comments can be changed.")
        old = comment.get("body", "")
        done = threads.comment_update({"caller": "mcp", "owner": args["owner"], "repo": args["repo"], "pr": args["pr"],
                                       "node_id": node, "text": args["text"], "seen": args["body_seen"]})
        if not done["updated"]:
            raise Refused(done["message"])
        comment["body"] = done["body"]

        def edit(base, entry):
            shared.log(base, {"pr": "%s/%s#%d" % key, "id": node, "field": "body", "old": old, "new": done["body"]})
        change(key, node, edit)
    elif name == "set_status":
        wanted = args["status"]
        if wanted not in ("none", "draft") + shared.STATUSES:
            raise Refused("Unknown status.")
        if comment["resolved"]:
            raise Refused("The conversation is resolved. Reopen it with set_resolved first.")

        note = args.get("change_request")
        if note is not None and not (comment["mine"] and comment["pending"]):
            raise Refused("Only your user's own pending comments say what should change.")
        if note is not None and not shared.valid("request", note):
            raise Refused("That is too long.")

        def edit(base, entry):
            seen = latest(found, comment)
            if note is not None:
                record(base, key, entry, node, "request", note)
            record(base, key, entry, node, "status", None if wanted in ("none", "draft") else wanted)
            record(base, key, entry, node, "seen_id", str(seen) if wanted == "addressed" and seen else None)
        change(key, node, edit)
    elif name == "write_draft":
        field, text = "draft", gc.strip_marker(args["text"].replace("\r\n", "\n").strip()).strip()
        if not shared.valid(field, text):
            raise Refused("That is too long.")

        def edit(base, entry):
            held = (entry.get(field) or {}).get("v") or ""
            if args["version"] != (entry.get(field) or {}).get("at") and held != text:
                raise Refused("The %s changed since you read it. Read the comment again." % field)
            record(base, key, entry, node, field, text)
        change(key, node, edit)
    return shown(found, comment, kept(key).get(node, {}), hunk=True)


def reply(message):
    """The JSON-RPC reply for one message, or None for a notification."""
    if not isinstance(message, dict) or "id" not in message:
        return None
    method, params, out = message.get("method"), message.get("params"), {"jsonrpc": "2.0", "id": message["id"]}
    params = params if isinstance(params, dict) else {}
    if method == "initialize":
        asked = params.get("protocolVersion")
        out["result"] = {"protocolVersion": asked if asked in PROTOCOLS else PROTOCOLS[0], "capabilities": {"tools": {}},
                         "serverInfo": {"name": NAME, "version": "1"}, "instructions": INSTRUCTIONS}
    elif method == "ping":
        out["result"] = {}
    elif method == "tools/list":
        out["result"] = {"tools": TOOLS}
    elif method == "tools/call":
        try:
            text, failed = json.dumps(call(params.get("name"), params.get("arguments") or {}), ensure_ascii=False), False
        except Refused as err:
            text, failed = str(err), True
        except HostError as err:
            text, failed = err.detail or err.state, True
        except Exception as err:
            text, failed = "The helper failed: " + type(err).__name__, True
        out["result"] = {"content": [{"type": "text", "text": text}], "isError": failed}
    else:
        out["error"] = {"code": -32601, "message": "Method not found"}
    return out


def serve(stdin=None, stdout=None):
    os.umask(0o077)
    stdin, stdout = stdin or sys.stdin.buffer, stdout or sys.stdout.buffer
    while True:
        line = stdin.readline(LINE_MAX + 1)
        if not line:
            return 0
        if len(line) > LINE_MAX:
            return 1
        try:
            message = json.loads(line.decode("utf-8"))
        except ValueError:
            continue
        out = reply(message)
        if out is not None:
            stdout.write((json.dumps(out) + "\n").encode("utf-8"))
            stdout.flush()
