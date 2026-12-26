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


def walkthrough(raw, files, commits, given, name):
    """Required parts must be right. An optional part that is wrong is left out."""
    try:
        summary = words(raw.get("summary"), "summary", 900)
        known = {f["path"] for f in files}
        titles = {c["sha"]: clean(c["title"]) for c in commits}
        changes = []
        if not isinstance(raw.get("changes"), list) or not 1 <= len(raw["changes"]) <= 20:
            raise Bad("changes must hold 1 to 20 entries")
        for n, change in enumerate(raw["changes"]):
            at = "changes[%d]" % n
            named = []
            for entry in change.get("files") or []:
                if entry.get("path") not in known:
                    raise Bad("%s.files names a file that is not in the diff" % at)
                keep = {"path": entry["path"]}
                first, last = entry.get("from"), entry.get("to")
                if isinstance(first, int) and isinstance(last, int) and 0 < first <= last:
                    keep.update({"from": first, "to": last})
                named.append(keep)
            if not named:
                raise Bad("%s.files is empty" % at)
            out = {"title": words(change.get("title"), at + ".title", 120), "files": named}
            lines = [t.strip() for f in files if f["path"] in {x["path"] for x in named} for _, _, _, t in f["lines"]]
            pair = {}
            for side in ("before", "after"):
                part = change.get(side) or {}
                quote = str(part.get("quote") or "").strip().lstrip("+-").strip()
                if part.get("text") and quote and any(quote in line for line in lines):
                    pair[side] = {"text": words(part["text"], side, 600), "quote": quote}
            if len(pair) == 2:
                out.update(pair)
            used = [{"sha": s, "title": titles[s]} for s in change.get("commits") or [] if s in titles]
            if used:
                out["commits"] = used
            changes.append(out)
        answer = {"summary": summary, "changes": changes}
        outside = [{"path": o["path"], "text": words(o.get("text"), "out_of_scope.text", 300)}
                   for o in (raw.get("out_of_scope") or [])[:50] if o.get("path") in known]
        if outside:
            answer["out_of_scope"] = outside
        total = len((given.get("ticket") or {}).get("points") or [])
        points = []
        for p in raw.get("points") or []:
            if 1 <= p.get("point", 0) <= total and 0 <= p.get("change", -1) <= len(changes):
                note = words(p.get("note") or "", "points.note", 160, True)
                points.append(dict({"point": p["point"], "change": p["change"]}, **({"note": note} if note else {})))
        if points:
            answer["points"] = points
        drawing = picture(raw.get("picture"), files) if given.get("picture") else None
        if drawing:
            answer["picture"] = drawing
        return answer
    except (Bad, AttributeError, KeyError, TypeError) as bad:
        why = bad if isinstance(bad, Bad) else "a field has the wrong form"
        raise Failure(("%s: %s." % (name, why))[:200])


def picture(raw, files):
    try:
        added = {(f["path"], n) for f in files for _, n, mark, _ in f["lines"] if mark == "+"}
        nodes, edges = [], []
        for node in raw["nodes"]:
            one = {"id": words(node["id"], "id", 40), "label": words(node["label"], "label", 40)}
            if node.get("changed"):
                if (node.get("path"), node.get("line")) not in added:
                    return None
                one.update({"changed": True, "path": node["path"], "line": node["line"]})
            nodes.append(one)
        ids = {n["id"] for n in nodes}
        for edge in raw["edges"]:
            if edge["from"] not in ids or edge["to"] not in ids:
                return None
            edges.append({"from": edge["from"], "to": edge["to"], "label": words(edge["label"], "label", 40)})
        reached = {nodes[0]["id"]}
        for _ in nodes:
            for edge in edges:
                if edge["from"] in reached or edge["to"] in reached:
                    reached |= {edge["from"], edge["to"]}
        if len(ids) != len(nodes) or reached != ids or not (3 <= len(nodes) <= 8 and 2 <= len(edges) <= 10):
            return None
        return {"nodes": nodes, "edges": edges}
    except (Bad, AttributeError, KeyError, TypeError, IndexError):
        return None
