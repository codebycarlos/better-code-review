# Connect your own reviewer

A reviewer is any program that reads a pull request and saves one JSON file. It can be a script, a coding agent or a CI job, in any language. The [reviewer contract](../reviewer-contract.md) is the full description. If this guide and the contract differ, the contract is right.

This guide builds a very small reviewer. It has no AI, so you can see how the parts fit.

## 1. Write the reviewer

This one asks about every `TODO` that a pull request adds. Save it as `todo-reviewer.py`:

<!-- example: todo-reviewer.py -->
```python
#!/usr/bin/env python3
"""A very small reviewer. It asks about every new TODO in a pull request."""
import json
import os
import re
import subprocess
import uuid
from datetime import datetime, timezone
from pathlib import Path

PR = os.environ["AI_PR_REVIEW_PR"]
FILE = Path(os.environ["AI_PR_REVIEW_FILE"])


def gh(*args):
    return subprocess.run(["gh", *args], check=True, capture_output=True, text=True).stdout


def save(review):
    # Write to a hidden name, then rename, so nobody reads half a file.
    hidden = FILE.with_name("." + FILE.name)
    hidden.write_text(json.dumps(review, indent=2), encoding="utf-8")
    os.replace(hidden, FILE)


def new_lines(diff):
    """Every added line, as (path, line number, text)."""
    path, number, in_code = "", 0, False
    for row in diff.split("\n"):
        start = re.match(r"@@ -\S+ \+(\d+)", row)
        if row.startswith("diff --git "):
            in_code = False
        elif start:
            number, in_code = int(start.group(1)), True
        elif not in_code:
            if row.startswith("+++ b/"):
                path = row[len("+++ b/"):]
        elif row.startswith("+"):
            yield path, number, row[1:]
            number += 1
        elif row.startswith(" "):
            number += 1


review = {
    "format": 1,
    "id": "todo-" + uuid.uuid4().hex,
    "pr": PR,
    "head_sha": gh("pr", "view", PR, "--json", "headRefOid", "--jq", ".headRefOid").strip(),
    "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "state": "running",
    "findings": [],
    "progress": {"text": "Reading the change"},
}
save(review)

try:
    for path, number, text in new_lines(gh("pr", "diff", PR)):
        if "TODO" in text:
            review["findings"].append({
                "id": "todo-%d" % (len(review["findings"]) + 1),
                "title": "A new TODO",
                "path": path,
                "line": number,
                "body": "This adds a TODO. Is there a ticket for it?",
            })
    review["checks"] = [{"name": "New TODOs", "state": "ran", "findings": [f["id"] for f in review["findings"]]}]
    review["state"] = "done"
except subprocess.CalledProcessError:
    review["state"] = "failed"
    review["message"] = "The change could not be read from GitHub. Try again."
del review["progress"]
save(review)
print("Found %d new TODOs." % len(review["findings"]))
```

It follows the contract in five ways:

- It saves the file **twice**: `running` at the start, so the page shows progress, and `done` or `failed` at the end.
- It reads the pull request's address and the file's path from the environment.
- It leaves out what it does not know. With no `summary`, there is no Insert AI summary button.
- When it fails, it gives a `message` that says what to do.
- It prints a line at the end. If a reviewer saves no file, **Read the answer** shows what it printed.

## 2. Try it by hand

```sh
chmod +x todo-reviewer.py
AI_PR_REVIEW_PR=https://github.com/acme/app/pull/42 \
AI_PR_REVIEW_FILE="$PWD/review.json" \
./todo-reviewer.py
```

Use the address of a real pull request that you can open. The file looks like this:

<!-- example: review.json -->
```json
{
  "format": 1,
  "id": "todo-0f8c2d5e6b7a49138c1d2e3f4a5b6c7d",
  "pr": "https://github.com/acme/app/pull/42",
  "head_sha": "9c41d7e2b3a4958677685940312ab4c5d6e7f809",
  "created_at": "2026-01-15T10:30:00Z",
  "state": "done",
  "findings": [
    {
      "id": "todo-1",
      "title": "A new TODO",
      "path": "src/basket.ts",
      "line": 42,
      "body": "This adds a TODO. Is there a ticket for it?"
    }
  ],
  "checks": [
    {
      "name": "New TODOs",
      "state": "ran",
      "findings": [
        "todo-1"
      ]
    }
  ]
}
```

## 3. Check the file

From the top of this repo:

```sh
python3 format/check_review.py /path/to/review.json
```

A good file gives:

```
/path/to/review.json: right
```

A bad one says what is wrong, and where. The extension loads files with the same code. For example, without `head_sha`:

```
/path/to/review.json: wrong
  head_sha is missing
```

## 4. See it on GitHub

Copy the file into the reviews folder:

```sh
mkdir -p ~/.local/share/ai-pr-review/reviews
cp review.json ~/.local/share/ai-pr-review/reviews/my-first-review.json
```

Open the pull request. The AI review row shows the review. The **Checks** tab names the finding.

You need nothing more. A reviewer that you start yourself, or that runs on a timer, only has to save files in this folder.

## 5. Start it from Chrome

To start a review from the page, say how to run your reviewer. Create `~/.config/ai-pr-review/commands.json`:

```json
{
  "review": ["/full/path/to/todo-reviewer.py"]
}
```

A command is a list: the full path, then each argument. There is no shell, so `~` and `$HOME` do not work here.

Now press **Run AI review** on the AI review row, then confirm. The helper starts your program in your clone of the repository, and gives it:

| What | Where |
|---|---|
| The [review prompt](ai-review.md#write-your-review-prompt) | Standard input |
| The pull request's address | `AI_PR_REVIEW_PR`, or `{pr}` in the command |
| The file to save | `AI_PR_REVIEW_FILE`, or `{file}` in the command |
| The commit to start after, for [new commits only](coming-back.md#review-only-the-new-commits) | `AI_PR_REVIEW_SINCE`, or `{since}` in the command |

**Review new commits with AI** appears only if the command holds `{since}`, for example `"--since={since}"`.

The clone can hold your unsaved work, so a reviewer must change nothing in it. This small example ignores the prompt. An AI reviewer would send it to its AI.

## 6. Turn on the other AI buttons

**Create walkthrough with AI** uses a second command, `answer`. **Improve with AI**, **Ask AI about this comment**, **Draft reply with AI** and **Check with AI** do not: they use **Your AI** in Preferences.

```json
{
  "review": ["/full/path/to/todo-reviewer.py"],
  "answer": ["/full/path/to/my-ai", "--no-tools"]
}
```

It gets a prompt on standard input and prints the answer on standard output. It has 3 minutes. It reads text that other people wrote, so it **must have no tools and no access to files or the network**. `my-ai` and `--no-tools` are stand-ins. Use your own program and its options.

With the Claude command line tool, for example, the [contract](../reviewer-contract.md) gives a safe line that uses `claude -p` with `--tools ""` and other limits.

The `answer` program does not get your whole environment. It gets your home folder, `PATH`, language, proxy settings and the variables that common AI tools use. The contract lists them.

Without `answer`, the walkthrough is hidden. You can also turn each AI button off in [Preferences](settings.md#ai-features).

Both commands use whatever account is signed in to that program. The extension never chooses, shows or stores one.

## 7. Add comments to GitHub

This example adds nothing to GitHub, and that is allowed. If you want pending comments with the AI review label, your reviewer adds them, not the extension. Read [the contract](../reviewer-contract.md) first. It explains the hidden mark, and how to never add a comment twice.

## Next steps

- Say what you checked, and what you did not, with `checks`.
- Report [conventions](conventions.md) and the [ticket](walkthrough.md#what-is-in-it), if you read them.
- Copy the files in `format/examples/` into your own tests.
