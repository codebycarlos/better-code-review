# Adapters

An adapter is the small program that connects the Better Code Review Helper to one agent, on macOS and Linux. One adapter [comes with it](https://github.com/codebycarlos/better-code-review/tree/main/helper/adapters/claude).

To use another agent, open Preferences and, under **Your agent adapter**, choose **Other** and press **Copy prompt**. Paste it into your coding tool. It writes the adapter and tells you the name to type. The code runs on your computer, so read it first.

## Requirements

- Your adapter is one program at `~/.local/share/better-code-review/adapters/<name>/adapter`. Updating the helper keeps it.
- `<name>` has up to 40 lower-case letters, numbers and underscores. `claude` is taken.
- The file is executable (`chmod +x`) and starts with a line such as `#!/usr/bin/env python3`.
- It reads one request on standard input and writes one answer on standard output, in the form the interface describes. Print nothing else there.
- It must answer `hello` with your agent's name, its version and `problem` (or `null`), and do every job.
- Send your agent the `instructions` from the request and the data, with no prompt of your own. People change prompts in Preferences.
- Don't add steps of your own that post or submit. The person's own setup decides that.

Follow all of [the adapter interface](https://github.com/codebycarlos/better-code-review/blob/main/interface/INTERFACE.md): the jobs, fields and limits. The helper installs a copy as `~/.local/share/better-code-review/adapter-kit/INTERFACE.md`.

## Worked example

This one has no agent behind it: **Edit** removes extra spaces, and it says it cannot do the rest. Change each job to ask your agent.

````python
#!/usr/bin/env python3
"""An adapter with no agent behind it: Edit tidies the spaces in a comment. It says it cannot do the other jobs."""
import json
import re
import struct
import sys

NOT_HERE = "This example does not do that."


def read():
    size = struct.unpack("=I", sys.stdin.buffer.read(4))[0]
    return json.loads(sys.stdin.buffer.read(size))


def send(message):
    data = json.dumps(dict(message, interface=2)).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def hello(data):
    return {"name": "Tidy spaces", "version": "1.0.0", "problem": None}


# code fences, indented lines, indentation and inline code are kept as they are; other runs of spaces become one
KEPT = re.compile(r"(```[\s\S]*?(?:```|\Z)|~~~[\s\S]*?(?:~~~|\Z)|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\2(?!`)|^(?: {4}|\t).*$|^[ \t]+)|[ \t]+", re.M)


def improve(data):
    return {"results": [{"key": c["key"], "text": KEPT.sub(lambda m: m.group(1) or " ", c["thread"][-1]["body"]).strip("\n").rstrip(),
                         "error": None} for c in data["comments"]]}


def cannot(data):
    return {"results": [{"key": c["key"], "error": NOT_HERE} for c in data["comments"]]}


JOBS = {"hello": hello, "improve": improve, "reply": cannot, "check": cannot, "explain": cannot,
        "reviews": lambda data: {"reviews": []}, "addresses": lambda data: {"runs": []}}

try:
    request = read()
    job = JOBS.get(request["job"])
    if job:
        send({"ok": True, "output": job(request["input"])})
    else:
        send({"ok": False, "error": {"code": "unsupported", "message": NOT_HERE}})
except Exception as err:  # the person must always get an answer
    print(repr(err), file=sys.stderr)
    send({"ok": False, "error": {"code": "failed", "message": "The request could not be done. Try again."}})
````

## Connect it

Type the name in Preferences, under **Your agent adapter**, and press **Connect**.
