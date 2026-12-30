#!/usr/bin/env python3
"""Runs one review in its own process, so that Chrome can quit. usage: runner.py <review id>"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import review  # noqa: E402
import reviews  # noqa: E402
from common import Failure  # noqa: E402


def main(review_id):
    reviews.remember(review_id, os.getpid())
    message = "The review could not finish. Run it again."
    try:
        review.review(review_id)
    except Failure as failure:
        message = str(failure)
    finally:
        reviews.save(review_id, state="failed", message=message[:200])


if __name__ == "__main__":
    main(sys.argv[1])
