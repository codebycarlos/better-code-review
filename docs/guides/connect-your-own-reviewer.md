# Connect your own reviewer

A reviewer is any program that reads a pull request and saves one JSON file. This guide builds a small one, without AI. The [reviewer contract](../reviewer-contract.md) has the full format.

You need the [helper](getting-started.md#install-the-helper), Python 3 and `gh`. To use an AI without writing a script, see [Connect an AI](getting-started.md#connect-an-ai).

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

In your own reviewer, do the same:

- Save the file **twice**: `running` at the start, so the page shows progress, and `done` or `failed` at the end.
- On failure, give a `message` that says what to do.
- Print something useful. If no file is saved, **Read the answer** shows what was printed.

## 2. Try it by hand

```sh
chmod +x todo-reviewer.py
AI_PR_REVIEW_PR=https://github.com/acme/app/pull/42 \
AI_PR_REVIEW_FILE="$PWD/review.json" \
./todo-reviewer.py
```

Use a real pull request that you can open. The file looks like this:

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

A bad one says what is wrong:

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

Open the pull request. The AI review row shows the review, and the **Checks** tab names the finding.

If you start your reviewer yourself or on a timer, stop here: it only has to save files in this folder.

## 5. Start it from Chrome

Create `~/.config/ai-pr-review/commands.json`:

```json
{
  "review": ["/full/path/to/todo-reviewer.py"]
}
```

List the full path, then each argument. Shell syntax such as `$HOME` does not work here.

Set the repository's folder under [Repository folders](settings.md#repository-folders), then press **Run AI review** on the pull request and confirm. Your program starts in that folder, and gets:

| What | Where |
|---|---|
| The [review prompt](ai-review.md#write-your-review-prompt) | Standard input |
| The pull request's address | `AI_PR_REVIEW_PR`, or `{pr}` in the command |
| The file to save | `AI_PR_REVIEW_FILE`, or `{file}` in the command |
| The commit to start after, for [new commits only](coming-back.md#review-only-the-new-commits) | `AI_PR_REVIEW_SINCE`, or `{since}` in the command |

**Review new commits with AI** appears only if the command contains `{since}`, for example `"--since={since}"`.

The folder can hold your unsaved work, so your reviewer must not change anything in it.

## 6. Add comments to GitHub

To get pending comments, your reviewer must add them itself. The contract explains [the hidden mark](../reviewer-contract.md#the-hidden-mark) that identifies them, and how to [never add one twice](../reviewer-contract.md#never-add-anything-twice).

## Next steps

- List what you checked, and what you did not, in `checks`.
- Report [conventions](conventions.md) and the [ticket](../reviewer-contract.md#the-ticket).
- Test against the files in `format/examples/`.
