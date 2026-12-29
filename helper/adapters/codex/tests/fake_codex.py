#!/usr/bin/env python3
"""Stands in for codex: answers a review with one finding."""
import json
import sys

args = sys.argv[1:]
sys.stdin.read()
finding = {"path": "src/basket.ts", "side": "RIGHT", "line": 2, "title": "Only the last price counts",
           "body": "`total` is replaced, not added to.", "convention": ""}
with open(args[args.index("--output-last-message") + 1], "w") as handle:
    json.dump({"reviewed": True, "problem": "", "summary": "One bug.", "findings": [finding]}, handle)
