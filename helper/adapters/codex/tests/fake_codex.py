#!/usr/bin/env python3
"""Stands in for codex: keeps what it was asked, and answers a review with one finding or a comment job with one text."""
import json
import sys
from pathlib import Path

args = sys.argv[1:]
asked = sys.stdin.read()
(Path.home() / "asked.txt").write_text(asked)
finding = {"path": "src/basket.ts", "side": "RIGHT", "line": 2, "title": "Only the last price counts",
           "body": "`total` is replaced, not added to.", "convention": ""}
with open(args[args.index("--output-last-message") + 1], "w") as handle:
    json.dump({"results": [{"key": "c1", "text": "Shorter."}]} if "You improve review comments" in asked else
              {"reviewed": True, "problem": "", "summary": "One bug.", "findings": [finding]}, handle)
