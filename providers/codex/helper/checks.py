"""Nothing Claude says reaches the extension before it has been checked here."""
import re
from collections import Counter

import pulls
from common import Failure

FLAGS = re.compile("\U0001F3F4\U000E0067\U000E0062(?:\U000E0065\U000E006E\U000E0067|\U000E0073\U000E0063\U000E0074|"
                   "\U000E0077\U000E006C\U000E0073)\U000E007F")
INVISIBLE = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff"
                       "\U000E0000-\U000E007F]")
CODE = re.compile(r"(```[\s\S]*?```|~~~[\s\S]*?~~~|``[^\n]*?``|`[^`\n]+`)")
LINK = re.compile(r"(?:https?://|www\.)[^\s<>()\]]+|\]\([^)\n]*\)|<\/?[a-z][^>\n]*>", re.I)
MENTION = re.compile(r"(?<![\w.])@[a-z0-9][a-z0-9-]*(?:/[a-z0-9_-]+)?", re.I)
NITPICK = re.compile(r"^\s*(?:\*\*|__|\*|_)?nit(?:pick)?\b(?:\*\*|__|\*|_)?:?", re.I)
PICTURE = re.compile(r"!\[|<!--|<img\b", re.I)
SHA = re.compile(r"\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b", re.I)
CLAIM = re.compile(r"\b(?:i|we)(?:['\u2019]ve)?(?: have)?(?: now| already| just| also)? "
                   r"(?:addressed|fixed|changed|updated|removed|added|renamed|moved|replaced|resolved)\b", re.I)
ANSWERS = ("addressed", "partly", "not_addressed", "unsure")
LIMITS = {"improve": 60000, "ask": 6000, "reply": 2000, "check": 300}


class Bad(Exception):
    """A field and what is wrong with it."""


def clean(text):
    flags = FLAGS.findall(text)
    parts = [INVISIBLE.sub("", part) for part in FLAGS.split(text)]
    return "".join(p + (flags[i] if i < len(flags) else "") for i, p in enumerate(parts))


def words(value, field, limit, empty=False):
    if not isinstance(value, str):
        raise Bad("%s is missing" % field)
    value = clean(value).strip()
    if not value and not empty:
        raise Bad("%s is empty" % field)
    if len(value) > limit:
        raise Bad("%s is too long" % field)
    return value


def prose(text):
    return " ".join(CODE.split(text)[::2])


def found(pattern, text):
    return {m.strip().rstrip(".,;:!?").lower() for m in pattern.findall(prose(text))}


def proofs(raw, commits, field):
    by_sha = {c["sha"]: c for c in commits}
    out = []
    for n, proof in enumerate(raw[:10]):
        at = "%s[%d]" % (field, n)
        commit = by_sha.get(proof.get("sha"))
        if not commit:
            raise Bad("%s.sha is not a commit of this pull request" % at)
        quote = proof.get("quote")
        where = pulls.locate(commit["files"], proof.get("path"), quote) if isinstance(quote, str) else None
        if where is None:
            raise Bad("%s.quote is not in that commit's diff" % at)
        one = {"sha": commit["sha"], "path": proof["path"], "quote": quote.rstrip("\n")}
        if where[0]:
            one["line"] = where[0]
            if where[1] != where[0]:
                one["end_line"] = where[1]
        out.append(one)
    return out


def one_result(job, raw, comment, commits):
    original = comment["thread"][-1]["body"]
    empty = job == "reply"
    text = words(raw.get("text"), "text", LIMITS[job], empty)
    out = {"key": comment["key"], "text": text}
    proof = proofs(raw.get("proof") or [], commits, "proof") if job in ("reply", "check") else []
    note = words(raw.get("note") or "", "note", 300, True) if job == "reply" else ""
    if PICTURE.search(prose(text + " " + note)) and not (job == "improve" and PICTURE.search(original)):
        raise Bad("text holds an image or HTML")
    if job == "improve":
        if len(text) > len(original) * 3 + 600:
            raise Bad("text is far longer than the comment")
        if Counter(CODE.findall(original)) - Counter(CODE.findall(text)):
            raise Bad("text changes or drops code")
        opening = NITPICK.match(original)
        if opening and not text.lower().startswith(opening.group().strip().lower()):
            raise Bad('text drops the opening "Nitpick"')
        if found(LINK, text) - found(LINK, original) or found(MENTION, text) - found(MENTION, original):
            raise Bad("text adds a link or a mention")
    if job in ("ask", "check") and found(LINK, text):
        raise Bad("text has a link")
    if job == "reply":
        known = "\n".join([m["body"] for m in comment["thread"]] + [comment.get("diff_hunk", "")]
                          + [p["sha"] for p in proof]).lower()
        if not text and not note:
            raise Bad("note is missing, and text is empty")
        if any(x not in known for x in found(LINK, text)) or found(MENTION, text) - found(MENTION, known):
            raise Bad("text adds a link or a mention")
        if any(x.lower() not in known for x in SHA.findall(text)):
            raise Bad("text names an unknown commit")
        if not proof and CLAIM.search(prose(text)):
            raise Bad("text says the code changed, but proof is missing")
        if note:
            out["note"] = note
        if raw.get("view") in ("agrees", "disagrees", "unsure"):
            out["view"] = raw["view"]
    if job == "check":
        if raw.get("answer") not in ANSWERS:
            raise Bad("answer is not one of the four answers")
        out["answer"] = raw["answer"]
        if out["answer"] in ("addressed", "partly") and not proof:
            raise Bad("proof is missing")
    if proof:
        out["proof"] = proof
    return out


def comment_results(job, raw, comments, commits, name):
    """A missing or unknown key fails the whole job. A bad result fails only its own comment."""
    asked = {c["key"]: c for c in comments}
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
    for key, comment in asked.items():
        try:
            out.append(one_result(job, seen[key], comment, commits))
        except (Bad, AttributeError, KeyError, TypeError) as bad:
            why = bad if isinstance(bad, Bad) else "a field has the wrong form"
            out.append({"key": key, "error": ("%s: %s." % (name, why))[:200]})
    return out
