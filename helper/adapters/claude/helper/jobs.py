"""The three comment jobs: one call each, for one comment or many."""
import json

import pulls
from common import NAME, VERSION, Failure, ask

ANSWERS = ("addressed", "partly", "not_addressed", "unsure")


def text():
    return {"type": "string"}


def shape(required, **properties):
    return {"type": "object", "properties": properties, "required": required, "additionalProperties": False}


def rows(item, **more):
    return dict({"type": "array", "items": item}, **more)


PROOF = shape(["sha", "path", "quote"], sha=text(), path=text(), quote=text())


def comments_schema(job, keys):
    fields = {"key": {"enum": keys}, "text": text()}
    required = ["key", "text"]
    if job == "reply":
        fields.update(view={"enum": ["agrees", "disagrees", "unsure"]}, note=text(), proof=rows(PROOF, maxItems=10))
        required += ["view", "proof"]
    if job == "check":
        fields.update(answer={"enum": list(ANSWERS)}, proof=rows(PROOF, maxItems=10))
        required += ["answer", "proof"]
    return shape(["results"], results=rows(shape(required, **fields), minItems=len(keys), maxItems=len(keys)))


def placed(proof, commits):
    """The proof with its line numbers, where the quote is found in that commit."""
    out = dict(proof)
    commit = next((c for c in commits if c["sha"] == proof.get("sha")), None)
    quote = proof.get("quote")
    where = pulls.locate(commit["files"], proof.get("path"), quote) if commit and isinstance(quote, str) else None
    if where and where[0]:
        out["line"] = where[0]
        if where[1] != where[0]:
            out["end_line"] = where[1]
    return out


def comment_results(job, raw, comments, commits, name):
    """One result for each comment asked about, as the agent wrote it. A missing or unknown key fails the whole job."""
    asked = [c["key"] for c in comments]
    results = raw.get("results")
    if not isinstance(results, list):
        raise Failure("%s: results is missing." % name)
    seen = {}
    for n, result in enumerate(results):
        key = result.get("key") if isinstance(result, dict) else None
        if key not in asked or key in seen:
            raise Failure("%s: results[%d].key is missing, unknown or repeated." % (name, n))
        seen[key] = result
    if len(seen) != len(asked):
        raise Failure("%s: results is missing a key that was asked for." % name)
    out = []
    for key in asked:
        one = {k: v for k, v in seen[key].items() if k in ("key", "text", "note", "view", "answer") and v != ""}
        one["text"] = str(seen[key].get("text", "")).strip()
        proof = [placed(p, commits) for p in seen[key].get("proof") or []]
        if proof:
            one["proof"] = proof
        out.append(one)
    return out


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
    # the prompt is the one in Preferences; the input holds only data
    raw = ask(json.dumps(sent, ensure_ascii=False), comments_schema(job, [c["key"] for c in asked]),
              ["--system-prompt", given["instructions"]])
    return {"results": comment_results(job, raw, asked, commits, "%s %s, %s" % (NAME, VERSION, job))}
