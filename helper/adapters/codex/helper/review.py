"""One AI review. Your Codex gets your review request and runs as you set it up, with your plugins, skills and
permissions. What it finds goes into your pending review, which is never submitted by this code."""
import hashlib
import os
import re
import signal
import subprocess
import sys

import pulls
import reviews
from checks import CODE, INVISIBLE, MENTION
from common import DATA, Failure, config, read_json, run_review
from threads import add_comments, not_added

TEXT = {"type": "string"}


def shape(**properties):
    return {"type": "object", "properties": properties, "required": list(properties), "additionalProperties": False}


SCHEMA = shape(reviewed={"type": "boolean"}, problem=TEXT, summary=TEXT, findings={"type": "array", "items": shape(
    path=TEXT, side={"type": "string", "enum": ["RIGHT", "LEFT"]}, line={"type": "integer"}, title=TEXT, body=TEXT,
    convention=TEXT)})
ASKED = ("Better Code Review started this review. Do not post, submit or send anything on GitHub. Return what you found "
         "as the structured answer, and Better Code Review adds each finding to the person's pending review. For each "
         "finding give the file's path, the line number (side RIGHT for a line of the new file, LEFT for a removed line) "
         "and the comment to post. convention is the name of the written rule it breaks, or empty. If you could not read "
         "the change, set reviewed to false and say why in problem.")


def plain(text, limit):
    """Text that is safe to put in a comment: no picture, hidden mark, link or mention."""
    text = INVISIBLE.sub("", str(text))
    text = re.sub(r"<!--[\s\S]*?(-->|$)", "", text)
    parts = CODE.split(text)
    # a markdown link can leave the page with no scheme, as in [x](//host), so text that holds one is dropped
    # a reference definition can do the same, as in [1]: //host
    if any("](" in part or re.search(r"^[ \t>*+\-\d.)]*\[[^\]\n]+\]:\s*\S", part, re.M) for part in parts[::2]):
        return ""
    for n in range(0, len(parts), 2):
        part = re.sub(r"<(?=[A-Za-z/!])", "&lt;", parts[n])
        part = re.sub(r"(?:https?://|www\.|(?<![\w:/])//(?=[\w-]+\.[\w-]))[^\s()\]]+", "(link removed)", part, flags=re.I)
        parts[n] = MENTION.sub(lambda m: "`%s`" % m.group(), part)
    return "".join(parts).strip()[:limit]


def findings_of(raw, files):
    """(finding, match) for each. One on a line GitHub takes no comment on is listed as not added, with no match."""
    lines = {(f["path"], side, n): text.strip() for f in files for side, n, _, text in f["lines"]}
    merged = {}
    for one in raw.get("findings", [])[:100]:
        where = (str(one.get("path", "")), str(one.get("side", "")), one.get("line"))
        body = plain(one.get("body", ""), 4000)
        if body and where in merged:
            merged[where]["body"] = (merged[where]["body"] + "\n\n" + body)[:8000]
        elif body:
            merged[where] = dict(one, body=body)
    out = []
    for (path, side, line), one in merged.items():
        finding = {"id": "f%d" % (len(out) + 1), "body": one["body"]}
        if path and side in ("RIGHT", "LEFT") and type(line) is int and line > 0:
            finding.update(path=path, side=side, line=line)
        title, convention = plain(one.get("title", ""), 200), plain(one.get("convention", ""), 200)
        if title:
            finding["title"] = title
        if convention:
            finding["convention"] = {"title": convention}
        match = ""
        if (path, side, line) in lines:
            text = lines[(path, side, line)]
            # which of the lines with these words it is, so that each gets its own key and an edit elsewhere keeps it
            before = sum(1 for (p, s, n), other in lines.items() if (p, s) == (path, side) and n < line and other == text)
            key = (path, side, text) + ((str(before),) if before else ())
            match = hashlib.sha256("\0".join(key).encode("utf-8", "replace")).hexdigest()[:16]
        else:
            finding["comment"] = not_added("That line is not part of the change on GitHub.")
        out.append((finding, match))
    return out


def review(review_id, lock_fd):
    given = read_json(reviews.paths(review_id)[1])
    url = given["pr"]["url"]
    reviews.progress(review_id, "Codex is reviewing")
    head = pulls.view(url)["headRefOid"]
    reviews.save(review_id, head_sha=head)
    since = given.get("since_sha")
    request = given.get("instructions") or "Please do a PR review of " + url
    if since:
        request += "\n\nReview only the commits after " + since + "."
    folder = given["pr"].get("folder")
    cwd = folder if folder and os.path.isdir(folder) else str(DATA)
    answer = run_review(request + "\n\n" + ASKED, SCHEMA, cwd, float(config()["review_minutes"]) * 60, lock_fd)
    if not answer.get("reviewed"):
        raise Failure(("Codex could not review this. " + plain(answer.get("problem", ""), 150)).strip()[:200])
    reviews.progress(review_id, "Adding comments")
    found = findings_of(answer, pulls.parse(pulls.diff(url)))
    add_comments(review_id, url, head, [(f, m) for f, m in found if m])
    done = {"state": "done", "findings": [f for f, _ in found]}
    summary = plain(answer.get("summary", ""), 4000)
    if summary:
        done["summary"] = summary
    if since:
        done["since_sha"] = since
        done["message"] = "Codex was asked to review only the commits after %s." % since[:7]
    reviews.save(review_id, **done)


def run(review_id, lock_fd):
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))  # so the temporary folder is removed
    try:
        review(review_id, lock_fd)
    except subprocess.TimeoutExpired:
        reviews.save(review_id, state="failed", message="The review passed its time limit and was ended.")
        os.killpg(0, signal.SIGKILL)
    except Exception as err:  # the file must say how it ended
        print(repr(err), file=sys.stderr)
        message = str(err) if isinstance(err, Failure) else "The review could not finish. Run it again."
        reviews.save(review_id, state="failed", message=message[:200])
