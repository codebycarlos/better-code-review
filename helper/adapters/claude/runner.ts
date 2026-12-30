// Runs one review in its own process, so that Chrome can quit: `runner <review id>`.
import { Failure } from './common.ts';
import { review } from './review.ts';
import * as reviews from './reviews.ts';

export async function main(reviewId: string): Promise<void> {
  process.umask(0o077);
  reviews.remember(reviewId, process.pid);
  let message = 'The review could not finish. Run it again.';
  try {
    await review(reviewId);
  } catch (err) {
    if (!(err instanceof Failure)) throw err;
    message = err.message;
  } finally {
    reviews.save(reviewId, { state: 'failed', message: message.slice(0, 200) });
  }
}
