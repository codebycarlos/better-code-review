#!/usr/bin/env python3
"""Stands in for claude: keeps the prompt it was given and answers with one finding."""
import json
import os
import sys

if sys.argv[1:3] == ["auth", "status"]:
    sys.exit(0)
with open(os.path.join(os.environ["HOME"], "prompt.txt"), "w") as handle:
    handle.write(sys.stdin.read())
finding = {"path": "src/basket.ts", "side": "RIGHT", "line": 2, "title": "Total is overwritten",
           "body": "This keeps only the last price.", "convention": ""}
print(json.dumps({"type": "result", "is_error": False, "structured_output": {
    "reviewed": True, "problem": "", "summary": "One bug.", "findings": [finding]}}))
