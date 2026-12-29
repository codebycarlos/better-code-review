"""The three comment jobs: one call each, for one comment or many, with no tools."""
import json
import tempfile

import checks
import pulls
from common import NAME, VERSION, claude_args, run_claude, structured

SETTINGS = {"disableAllHooks": True}


def text(limit=None):
    return dict({"type": "string"}, **({"maxLength": limit} if limit else {}))


def shape(required, **properties):
    return {"type": "object", "properties": properties, "required": required, "additionalProperties": False}


def rows(item, **more):
    return dict({"type": "array", "items": item}, **more)


PROOF = shape(["sha", "path", "quote"], sha=text(), path=text(), quote=text())


def comments_schema(job, keys):
    fields = {"key": {"enum": keys}, "text": text()}
    required = ["key", "text"]
    if job == "reply":
        fields.update(view={"enum": ["agrees", "disagrees", "unsure"]}, note=text(300), proof=rows(PROOF, maxItems=10))
        required += ["view", "proof"]
    if job == "check":
        fields.update(answer={"enum": list(checks.ANSWERS)}, proof=rows(PROOF, maxItems=10))
        required += ["answer", "proof"]
    return shape(["results"], results=rows(shape(required, **fields), minItems=len(keys), maxItems=len(keys)))


def call(prompt, given, schema, timeout):
    """The prompt is the one in Preferences. The input holds only data."""
    args = claude_args("", SETTINGS, schema) + ["--system-prompt", prompt]
    with tempfile.TemporaryDirectory() as empty:
        return structured(*run_claude(args, json.dumps(given, ensure_ascii=False), empty, timeout))


def comments(job, given):
    url = given["pr"]["url"]
    asked = given["comments"]
    sent = {k: given[k] for k in ("comments", "request", "style") if k in given}
    files = pulls.parse(pulls.diff(url))
    paths = {c.get("path") for c in asked}
    if job == "improve" and None not in paths:
        files = [f for f in files if f["path"] in paths]
    files, left_out = pulls.within(files)
    sent["diff"] = pulls.as_text(files)
    if left_out:
        sent["files_left_out"] = left_out
    commits = []
    if job in ("reply", "check"):
        commits, older = pulls.commits(url)
        if older:
            sent["older_commits_not_shown"] = older
        room, listed = pulls.DIFF_LIMIT, []
        for one in reversed(commits):
            body = pulls.as_text(one["files"])
            room -= len(body)
            listed.append({"sha": one["sha"], "title": one["title"], "diff": body if room >= 0 else "(too large to show)"})
        sent["commits"] = listed[::-1]
    raw = call(given["instructions"], sent, comments_schema(job, [c["key"] for c in asked]), 170 if len(asked) == 1 else 570)
    return {"results": checks.comment_results(job, raw, asked, commits, "%s %s, %s" % (NAME, VERSION, job))}
