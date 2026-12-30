// Runs one review or Address run in its own process, so that Chrome can quit: `runner <id>`. However it ends, the run does not
// stay `running`: a failure is saved here, and a process that was killed is seen as gone the next time the run is read.
import * as address from './address.ts';
import { Failure } from './common.ts';
import { review } from './review.ts';
import * as reviews from './reviews.ts';

export async function main(id: string): Promise<void> {
  process.umask(0o077);
  reviews.remember(id, process.pid);
  if (address.is(id)) return address.run(id);
  let message = 'The review could not finish. Run it again.', details: string | null = null;
  try {
    await review(id);
  } catch (err) {
    if (!(err instanceof Failure)) throw err;
    ({ message, details } = err);
  } finally {
    reviews.save(id, { state: 'failed', message: message.slice(0, 200), details });
  }
}
