# Adapters

An adapter connects the Better Code Review Helper to one AI. Two are built in:

- [Claude Code](https://github.com/codebycarlos/better-code-review/tree/main/helper/adapters/claude)
- [Codex](https://github.com/codebycarlos/better-code-review/tree/main/helper/adapters/codex). Nobody has tried it with real Codex yet.

The helper and its adapters run on macOS and Linux only for now; Windows is coming soon.

To use another AI, open Preferences and, under **Your AI**, choose **Other** and press **Copy prompt**. Paste it into your AI agent, which writes the adapter.

## Requirements

- Your adapter is one program at `~/.local/share/better-code-review/adapters/<name>/adapter`. Updating the helper keeps it.
- `<name>` has up to 40 lower-case letters, numbers and underscores. `claude` and `codex` are taken.
- The file is executable (`chmod +x`) and starts with a line such as `#!/usr/bin/env python3`.
- It reads one request on standard input and writes one answer on standard output. Each is a 4-byte length in the computer's byte order, then that many bytes of JSON.
- Every answer has `"interface": 1`. Print nothing else on standard output.
- It must answer `hello` with its name, version and jobs. List only the jobs that work.
- Send your AI the `instructions` from the request and the data, with no prompt of your own. People change prompts in Preferences.
- Never post anything in public.

Follow all of `~/.local/share/better-code-review/adapter-kit/INTERFACE.md`: the jobs, fields and limits.

## Worked example

This one has no AI: **Improve with AI** removes extra spaces. Change `improve` to send the comment to your AI and return its answer.

````python
#!/usr/bin/env python3
"""An adapter that can do one job: it tidies the spaces in a comment."""
import json
import re
import struct
import sys


def read():
    size = struct.unpack("=I", sys.stdin.buffer.read(4))[0]
    return json.loads(sys.stdin.buffer.read(size))


def send(message):
    data = json.dumps(dict(message, interface=1)).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def hello(data):
    return {"name": "Tidy spaces", "version": "1.0.0", "jobs": ["improve"]}


# code fences, indented lines, indentation and inline code are kept as they are; other runs of spaces become one
KEPT = re.compile(r"(```[\s\S]*?(?:```|\Z)|~~~[\s\S]*?(?:~~~|\Z)|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\2(?!`)|^(?: {4}|\t).*$|^[ \t]+)|[ \t]+", re.M)


def improve(data):
    return {"results": [{"key": c["key"], "text": KEPT.sub(lambda m: m.group(1) or " ", c["thread"][-1]["body"]).strip("\n").rstrip()}
                        for c in data["comments"]]}


JOBS = {"hello": hello, "improve": improve}

try:
    request = read()
    job = JOBS.get(request["job"])
    if job:
        send({"ok": True, "output": job(request["input"])})
    else:
        send({"ok": False, "error": {"code": "unsupported", "message": "This adapter cannot do that."}})
except Exception as err:  # the person must always get an answer
    print(repr(err), file=sys.stderr)
    send({"ok": False, "error": {"code": "failed", "message": "The request could not be done. Try again."}})
````

## Check it

Replace `my_ai` with your adapter's name:

```
python3 ~/.local/share/better-code-review/adapter-kit/check_adapter.py ~/.local/share/better-code-review/adapters/my_ai/adapter
```

The check makes real AI calls, which use your plan or add to your bill. Then type the name in Preferences, under **Your AI**, and press **Connect**.
