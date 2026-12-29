#!/usr/bin/env python3
"""Runs one review in its own process, so that Chrome can quit. usage: runner.py <review id>"""
import os
import sys
import threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import review  # noqa: E402
import reviews  # noqa: E402
from common import Failure  # noqa: E402

def main(review_id):
    reviews.remember(review_id, os.getpid())
    record, job = reviews.paths(review_id)[:2]
    limit = reviews.limit_seconds()
    over = threading.Event()

    def too_long():
        over.set()
        pids = reviews.tree(os.getpid())
        reviews.save(review_id, state="failed", message="The review passed its time limit and was ended.")
        reviews.end(pids)

    timer = threading.Timer(limit, too_long)
    timer.daemon = True
    timer.start()
    message = "The review could not finish. Run it again."
    try:
        review.review(review_id)
    except Failure as failure:
        message = str(failure)
    finally:
        if over.is_set():
            timer.join()
        else:
            timer.cancel()
            reviews.save(review_id, state="failed", message=message[:200])


if __name__ == "__main__":
    main(sys.argv[1])
