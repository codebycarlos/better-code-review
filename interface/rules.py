"""The rules of INTERFACE.md: the shapes in schema.json, and what a JSON Schema cannot say.

Every function yields or returns plain sentences. Needs Python 3.9 and nothing else.
"""
import json
import re
from collections import Counter
from pathlib import Path

SCHEMA = json.loads((Path(__file__).resolve().parent / "schema.json").read_text(encoding="utf-8"))
DEFS = SCHEMA["definitions"]
JOBS = SCHEMA["jobs"]
MAX_BYTES = SCHEMA["max_answer_bytes"]
COMMENT_JOBS = ("improve", "ask", "reply", "check")
KINDS = {"object": (dict, "an object"), "array": (list, "a list"), "string": (str, "text"),
         "integer": (int, "a whole number"), "boolean": (bool, "true or false")}

FLAGS = re.compile("\U0001F3F4\U000E0067\U000E0062(?:\U000E0065\U000E006E\U000E0067|\U000E0073\U000E0063\U000E0074|"
                   "\U000E0077\U000E006C\U000E0073)\U000E007F")
INVISIBLE = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff"
                       "\U000E0000-\U000E007F]")
CODE = re.compile(r"(?<!(?<!\\)\\)(```[\s\S]*?```|~~~[\s\S]*?~~~|``[^\n]*?``|`[^`\n]+`)")
LINK = re.compile(r"(?:https?://|www\.)[^\s<>()\]]+|\]\([^)\n]*\)|^\s*\[[^\]\n]+\]:\s*\S+|<\/?[a-z][^>\n]*>", re.I | re.M)
MENTION = re.compile(r"(?<![\w.])@[a-z0-9][a-z0-9-]*(?:/[a-z0-9_-]+)?", re.I)
NITPICK = re.compile(r"^\s*(?:\*\*|__|\*|_)?nit(?:pick)?\b(?:\*\*|__|\*|_)?:?", re.I)
PICTURE = re.compile(r"!\[|<!--|<img\b", re.I)
SHA = re.compile(r"\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b", re.I)
CLAIM = re.compile(r"\b(?:i|we)(?:['\u2019]ve)?(?: have)?(?: now| already| just| also)? "
                   r"(?:addressed|fixed|changed|updated|removed|added|renamed|moved|replaced|resolved)\b", re.I)


def place(at):
    return "".join("[%d]" % p if isinstance(p, int) else "." + p for p in at).lstrip(".")


def walk(schema, value, at=()):
    """Yields (place, what is wrong). Unknown fields are ignored, as the document says."""
    if "$ref" in schema:
        schema = DEFS[schema["$ref"].rsplit("/", 1)[1]]
    if value is None:
        yield at, "is null. Leave it out instead"
        return
    kind = schema.get("type")
    if kind:
        python, name = KINDS[kind]
        if not isinstance(value, python) or (kind == "integer" and isinstance(value, bool)):
            yield at, "must be " + name
            return
    if "const" in schema and (value != schema["const"] or type(value) is not type(schema["const"])):
        yield at, "must be " + json.dumps(schema["const"])
    if "enum" in schema and value not in schema["enum"]:
        yield at, "must be one of: " + ", ".join(schema["enum"])
    if kind == "integer" and value < schema.get("minimum", value):
        yield at, "must be %d or more" % schema["minimum"]
    if kind == "string":
        if len(value) < schema.get("minLength", 0):
            yield at, "is empty. Leave it out instead"
        elif "pattern" in schema and not re.search(re.sub(r"\$$", r"\\Z", schema["pattern"]), value):
            yield at, "is not in the right form. " + schema.get("description", "")
        if len(value) > schema.get("maxLength", len(value)):
            yield at, "is longer than %d characters" % schema["maxLength"]
    if kind == "array":
        if len(value) < schema.get("minItems", 0):
            yield at, "needs at least %d entries" % schema["minItems"]
        if len(value) > schema.get("maxItems", len(value)):
            yield at, "has more than %d entries" % schema["maxItems"]
        for n, item in enumerate(value):
            yield from walk(schema["items"], item, at + (n,))
    if kind == "object":
        for name in schema.get("required", []):
            if name not in value:
                yield at + (name,), "is missing"
        for name, needs in schema.get("dependencies", {}).items():
            for other in needs:
                if name in value and other not in value:
                    yield at, "has %s but no %s" % (name, other)
        for name, one in schema.get("properties", {}).items():
            if name in value:
                yield from walk(one, value[name], at + (name,))


def shape(name, value, at):
    """What is wrong with a value against one definition, as sentences."""
    return ["%s %s." % (place((at,) + where) if at else place(where) or name, what.rstrip("."))
            for where, what in walk(DEFS[name], value)]


def hidden(text):
    return Counter(INVISIBLE.findall(FLAGS.sub("", text)))


# A file name is GitHub's own text, like a diff: the joiners a real one may hold are not counted.
JOINERS = re.compile("[\u200b-\u200d\u2060\ufeff]")


def invisible(value, at, own=None):
    """Invisible characters anywhere in an answer. A walkthrough's copied diff and quotes are left alone."""
    if isinstance(value, str):
        extra = hidden(value) - (own or Counter())
        if extra:
            codes = ", ".join("U+%04X" % ord(c) for c in sorted(extra))
            yield "%s holds invisible characters (%s). Remove them before you answer." % (at, codes)
    elif isinstance(value, dict):
        for name, one in value.items():
            if name not in ("diff", "quote"):
                yield from invisible(name, at + " has a field name that")
                if name == "path" and isinstance(one, str):
                    one = JOINERS.sub("", one)
                yield from invisible(one, "%s.%s" % (at, name), own)
    elif isinstance(value, list):
        for n, one in enumerate(value):
            yield from invisible(one, "%s[%d]" % (at, n), own)


def prose(text):
    return " ".join(CODE.split(text)[::2])


def found(pattern, text):
    return [m.strip().rstrip(".,;:!?").lower() for m in pattern.findall(prose(text))]


def review_problems(review, at="review"):
    wrong = shape("review", review, at)
    if not isinstance(review, dict):
        return wrong
    seen = set()
    findings = review.get("findings")
    for n, f in enumerate(findings if isinstance(findings, list) else []):
        if not isinstance(f, dict):
            continue
        where = "%s.findings[%d]" % (at, n)
        one = f.get("id")
        if one == "_summary":
            wrong.append(where + ".id is a reserved name.")
        if isinstance(one, str):
            if one in seen:
                wrong.append(where + ".id is used twice.")
            seen.add(one)
        first, last = f.get("start_line"), f.get("line")
        if isinstance(first, int) and isinstance(last, int) and first >= last:
            wrong.append(where + ".start_line must be before line. Leave it out for one line.")
        body = f.get("body")
        if isinstance(body, str) and PICTURE.search(prose(body)):
            wrong.append(where + ".body holds an image, an HTML comment or the hidden mark. Send plain Markdown.")
    conventions = review.get("conventions")
    listed = {"checks": review.get("checks"), "conventions.list": conventions.get("list") if isinstance(conventions, dict) else None}
    for name, rows in listed.items():
        for n, row in enumerate(rows if isinstance(rows, list) else []):
            ids = row.get("findings") if isinstance(row, dict) else None
            for one in ids if isinstance(ids, list) else []:
                if isinstance(one, str) and one not in seen:
                    wrong.append("%s.%s[%d].findings names %s, which is not a finding of this review." % (at, name, n, one))
    return wrong + list(invisible(review, at))


def reviews_problems(output, pr):
    wrong, reviews = [], output["reviews"]
    ids, times = set(), []
    for n, review in enumerate(reviews):
        at = "reviews[%d]" % n
        wrong += review_problems(review, at)
        if not isinstance(review, dict):
            continue
        if isinstance(review.get("pr"), str) and review["pr"].lower() != pr.lower():
            wrong.append("%s.pr is %s, but %s was asked for." % (at, review["pr"], pr))
        if isinstance(review.get("id"), str):
            if review["id"] in ids:
                wrong.append(at + ".id is the same as an earlier review's.")
            ids.add(review["id"])
        if isinstance(review.get("created_at"), str):
            times.append(review["created_at"][:19])
    if times != sorted(times, reverse=True):
        wrong.append("reviews are not newest first, by created_at.")
    return wrong


def improve_problems(at, text, original):
    wrong = []
    if len(text) > len(original) * 3 + 600:
        wrong.append(at + " is far longer than the comment. The limit is 3 times the original plus 600 characters.")
    if Counter(CODE.findall(original)) - Counter(CODE.findall(text)):
        wrong.append(at + " changes or drops code from the comment. Keep code exactly as it is.")
    opening = NITPICK.match(original)
    if opening and not text.lower().startswith(opening.group().strip().lower()):
        wrong.append(at + ' drops the opening "Nitpick". Keep it.')
    if set(found(LINK, text)) - set(found(LINK, original)):
        wrong.append(at + " adds a link that the comment does not have.")
    if set(found(MENTION, text)) - set(found(MENTION, original)):
        wrong.append(at + " adds an @ mention that the comment does not have.")
    return wrong


def reply_problems(at, result, comment):
    wrong, text = [], result["text"]
    proof = result.get("proof") or []
    known = "\n".join([m["body"] for m in comment["thread"]] + [comment.get("diff_hunk", "")] + [p["sha"] for p in proof]).lower()
    if not text and not result.get("note"):
        wrong.append(at + ".text is empty, so say in note what the person must decide.")
    if any(one not in known for one in found(LINK, text)):
        wrong.append(at + ".text has a link that is not in the thread.")
    if set(found(MENTION, text)) - set(found(MENTION, known)):
        wrong.append(at + ".text has a mention that is not in the thread.")
    if any(one.lower() not in known for one in SHA.findall(text)):
        wrong.append(at + ".text names a commit that is not in the thread or the proof.")
    if not proof and CLAIM.search(prose(text)):
        wrong.append(at + ".text says the code changed, but gives no proof.")
    return wrong


def result_problems(job, at, result, comment):
    if "error" in result:
        return shape("result_error", result, at) + list(invisible(result, at))
    wrong = shape("result_" + job, result, at)
    original = "\n".join(m["body"] for m in comment["thread"][-1:])
    wrong += invisible(result, at, hidden(original) if job == "improve" else None)
    for n, proof in enumerate(result.get("proof") or [] if not wrong else []):
        if any(not line.startswith(("+", "-")) for line in proof.get("quote", "+").split("\n")):
            wrong.append("%s.proof[%d].quote must be changed lines, each starting with + or -." % (at, n))
    if wrong:
        return wrong
    text = result["text"]
    for name in ("text", "note"):
        added = PICTURE.search(prose(result.get(name, "")))
        if added and not (job == "improve" and added.group() in original):
            wrong.append("%s.%s holds an image or HTML. Send neither." % (at, name))
    if job == "improve":
        wrong += improve_problems(at + ".text", text, original)
    if job in ("ask", "check") and found(LINK, text):
        wrong.append(at + ".text has a link. Write no links.")
    if job == "reply":
        wrong += reply_problems(at, result, comment)
    if job == "check" and result["answer"] in ("addressed", "partly") and not any("quote" in p for p in result.get("proof", [])):
        wrong.append("%s says %s, but has no proof with a quote. The extension would show Not sure." % (at, result["answer"]))
    return wrong


def comment_problems(job, output, comments):
    """One result for each key, in any order."""
    wrong = shape("comments_output", output, "output")
    if wrong:
        return wrong
    asked = {c["key"]: c for c in comments}
    seen = Counter()
    for n, result in enumerate(output["results"]):
        at = "results[%d]" % n
        key = result.get("key")
        if not isinstance(key, str) or not key:
            wrong.append(at + ".key is missing.")
        elif key not in asked:
            wrong.append('%s.key is "%s", which was not asked for.' % (at, key))
        else:
            seen[key] += 1
            wrong += result_problems(job, at, result, asked[key])
    for key in asked:
        if not seen[key]:
            wrong.append('There is no result for the key "%s". Send one for every comment, with an error if you must.' % key)
        elif seen[key] > 1:
            wrong.append('The key "%s" has %d results. Send exactly one.' % (key, seen[key]))
    return wrong


def diff_lines(files, paths):
    return [line[1:].strip() for f in files if f["path"] in paths for line in f.get("diff", "").split("\n") if line[:1] in "+- " and line]


def walkthrough_problems(output, given):
    wrong = shape("walkthrough_output", output, "output")
    if wrong:
        return wrong
    files, changes = output["files"], output["changes"]
    known = {f["path"] for f in files}
    for n, f in enumerate(files):
        if "diff" in f and not f["diff"].startswith("@@"):
            wrong.append("output.files[%d].diff must start at the first @@." % n)
    for n, change in enumerate(changes):
        paths = {f["path"] for f in change["files"]}
        for path in sorted(paths - known):
            wrong.append("output.changes[%d] names %s, which is not in files." % (n, path))
        for side in ("before", "after"):
            if side in change and not any(change[side]["quote"].strip().lstrip("+-").strip() in line
                                          for line in diff_lines(files, paths)):
                wrong.append("output.changes[%d].%s.quote is not in the diff of its files." % (n, side))
    ticket = len(given.get("ticket", {}).get("points", []))
    for n, point in enumerate(output.get("points", [])):
        if point["change"] > len(changes) or (ticket and point["point"] > ticket):
            wrong.append("output.points[%d] counts past the end of the ticket points or the changes." % n)
    if "picture" in output:
        nodes, edges = output["picture"]["nodes"], output["picture"]["edges"]
        ids = {node["id"] for node in nodes}
        reached = {nodes[0]["id"]}
        for _ in nodes:
            for edge in edges:
                if edge["from"] in reached or edge["to"] in reached:
                    reached |= {edge["from"], edge["to"]}
        if len(ids) != len(nodes) or any(e["from"] not in ids or e["to"] not in ids for e in edges):
            wrong.append("output.picture needs a different id for each node, and edges between those ids.")
        elif reached != ids:
            wrong.append("output.picture has nodes that are not connected.")
        for n, node in enumerate(nodes):
            if node.get("changed") and not ("path" in node and "line" in node):
                wrong.append("output.picture.nodes[%d] is changed, so it needs a path and a line." % n)
    return wrong + list(invisible(output, "output"))


def output_problems(job, output, given):
    """What is wrong with the output of one job, for this input."""
    if job in COMMENT_JOBS:
        return comment_problems(job, output, given["comments"])
    if job == "walkthrough":
        return walkthrough_problems(output, given)
    name = JOBS[job]["output"]
    wrong = shape(name, output, "output")
    if wrong:
        return wrong
    if job == "reviews":
        return reviews_problems(output, given["pr"]["url"])
    return list(invisible(output, "output"))
