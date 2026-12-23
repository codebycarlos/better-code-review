#!/usr/bin/env python3
"""Checks review files against docs/reviewer-contract.md. Needs Python 3.9 and nothing else.

    python3 format/check_review.py FILE [FILE ...]
    some-command | python3 format/check_review.py -

Exit code: 0 when every file is right, 1 when one is wrong, 2 when it was called wrongly.
A field this version does not know is a warning, not an error. --strict makes it an error.

The program that shows reviews loads files with read_review(), so this command and that program always agree.
"""
import json
import re
import sys
from pathlib import Path

SCHEMA = json.loads((Path(__file__).resolve().parent / "review.schema.json").read_text(encoding="utf-8"))
MAX_BYTES = 5 * 1024 * 1024
KINDS = {"object": dict, "array": list, "string": str}
NAMES = {"object": "an object", "array": "a list", "string": "text", "integer": "a whole number"}


class Unreadable(Exception):
    """The file cannot be shown at all. The text says why."""


def fits(kind, value):
    if kind == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    return isinstance(value, KINDS[kind])


def matches(pattern, text):
    # Python's $ also matches before a last line break. The schema's does not.
    return re.search(re.sub(r"\$$", r"\\Z", pattern), text) is not None


def walk(schema, value, at=()):
    """Yields (place, kind, message). kind is wrong, long or unknown. place is a tuple of names and positions."""
    kind = schema.get("type")
    if kind and not fits(kind, value):
        yield at, "wrong", "must be " + NAMES[kind]
        return
    if "const" in schema and (value != schema["const"] or isinstance(value, bool)):
        yield at, "wrong", "must be %s" % json.dumps(schema["const"])
    if "enum" in schema and value not in schema["enum"]:
        yield at, "wrong", "must be one of: " + ", ".join(schema["enum"])
    if kind == "integer" and value < schema.get("minimum", value):
        yield at, "wrong", "must be %d or more" % schema["minimum"]
    if kind == "string":
        if len(value) < schema.get("minLength", 0):
            yield at, "wrong", "is empty. Leave it out instead"
        elif "pattern" in schema and not matches(schema["pattern"], value):
            yield at, "wrong", "is not in the right form. " + schema.get("description", "")
        if len(value) > schema.get("maxLength", len(value)):
            yield at, "long", "is longer than %d characters" % schema["maxLength"]
    if kind == "array":
        if len(value) > schema.get("maxItems", len(value)):
            yield at, "long", "has more than %d entries" % schema["maxItems"]
        for n, item in enumerate(value):
            yield from walk(schema["items"], item, at + (n,))
    if kind == "object":
        known = schema.get("properties", {})
        for name in schema.get("required", []):
            if name not in value:
                yield at + (name,), "wrong", "is missing"
        for name, needs in schema.get("dependencies", {}).items():
            for other in needs:
                if name in value and other not in value:
                    yield at, "wrong", "has %s but no %s" % (name, other)
        for name, item in value.items():
            if name in known:
                yield from walk(known[name], item, at + (name,))
            else:
                yield at + (name,), "unknown", "is not a field of format %d" % SCHEMA["properties"]["format"]["const"]


def items(value, *names):
    """The entries of a list some steps down, or nothing when a step is missing or has another type."""
    for name in names:
        value = value.get(name) if isinstance(value, dict) else None
    return list(enumerate(value)) if isinstance(value, list) else []


def beyond_schema(review):
    """What a JSON Schema cannot say."""
    seen = set()
    for n, f in items(review, "findings"):
        if not isinstance(f, dict):
            continue
        one = f.get("id")
        if one == "_summary":
            yield ("findings", n, "id"), "wrong", "is a reserved name"
        if isinstance(one, str):
            if one in seen:
                yield ("findings", n, "id"), "wrong", "is used twice"
            seen.add(one)
        first, last = f.get("start_line"), f.get("line")
        if fits("integer", first) and fits("integer", last) and first >= last:
            yield ("findings", n, "start_line"), "wrong", "must be before line. Leave it out for one line"
        if isinstance(f.get("body"), str) and "<!-- pr-review:" in f["body"]:
            yield ("findings", n, "body"), "wrong", "holds the hidden mark. Add the mark only on GitHub"
    for n, c in items(review, "checks"):
        for m, one in items(c, "findings"):
            if isinstance(one, str) and one not in seen:
                yield ("checks", n, "findings", m), "wrong", "names a finding that is not in this file"
    for n, c in items(review, "conventions", "list"):
        for m, one in items(c, "findings"):
            if isinstance(one, str) and one not in seen:
                yield ("conventions", "list", n, "findings", m), "wrong", "names a finding that is not in this file"


def problems(review):
    found = list(walk(SCHEMA, review))
    if isinstance(review, dict):
        found += beyond_schema(review)
    return found


def place(at):
    text = "".join("[%d]" % p if isinstance(p, int) else "." + p for p in at).lstrip(".")
    return text or "the file"


def parse(raw):
    if len(raw) > MAX_BYTES:
        raise Unreadable("the file is larger than 5 MB")
    try:
        review = json.loads(raw.decode("utf-8"))
    except (ValueError, RecursionError) as err:
        raise Unreadable("the file is not JSON in UTF-8 (%s)" % err)
    if not isinstance(review, dict):
        raise Unreadable("the file must hold one object")
    try:
        json.dumps(review, ensure_ascii=False).encode("utf-8")
    except UnicodeEncodeError:
        raise Unreadable("the file holds half of an emoji or other character pair")
    except RecursionError:
        raise Unreadable("the file is nested too deeply")
    return review


def read_review(raw):
    return shown(parse(raw))


def shown(review):
    """(review, left out) from a parsed file, changed in place to the way it is shown. Raises Unreadable.

    Text and lists that are too long are cut. A finding with a mistake is left out, and so is an optional part with one.
    A mistake in a required field makes the whole file unreadable."""
    version = review.get("format")
    if fits("integer", version) and version > SCHEMA["properties"]["format"]["const"]:
        raise Unreadable("newer")
    bad, parts, left_out = set(), set(), []
    for at, kind, message in problems(review):
        if kind == "unknown":
            continue
        if kind == "long":
            holder = review
            try:
                for step in at[:-1]:
                    holder = holder[step]
                limit = re.search(r"\d+", message)
                holder[at[-1]] = holder[at[-1]][:int(limit.group())]
            except IndexError:      # inside a part of a list that has already been cut off
                pass
            continue
        if at[:1] == ("findings",) and len(at) > 1:
            bad.add(at[1])
        elif not at or at[0] in SCHEMA["required"]:
            raise Unreadable("%s %s" % (place(at), message))
        else:
            parts.add(at[0])
        left_out.append("%s %s" % (place(at), message))
    review["findings"] = [f for n, f in enumerate(review["findings"]) if n not in bad]
    for name in parts:
        review.pop(name, None)
    return review, left_out


def main(argv):
    strict = "--strict" in argv
    names = [a for a in argv if a != "--strict"]
    if not names or any(a.startswith("--") for a in names):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    failed = False
    for name in names:
        try:
            raw = sys.stdin.buffer.read() if name == "-" else Path(name).read_bytes()
            found = problems(parse(raw))
        except (OSError, Unreadable) as err:
            print("%s: wrong\n  %s" % (name, err))
            failed = True
            continue
        errors = [p for p in found if strict or p[1] != "unknown"]
        failed = failed or bool(errors)
        print("%s: %s" % (name, "wrong" if errors else "right"))
        for at, kind, message in found:
            print("  %s%s %s" % ("" if (at, kind, message) in errors else "warning: ", place(at), message))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
