// Shared parts of the helper's requests: the error type, the reviews folder and the safe way to read it.
//
// Each module in this folder holds the requests of one job and exports OPS, request name to function. host.ts collects them.
// A request function takes the message and returns the reply's fields, or throws HostError(state, detail).
// The messages are in extension/CONTRACT.md.
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import * as store from './store.ts';

export const PROTOCOL = 4;
export const SHA = /^[0-9a-f]{40}$/;

export class HostError extends Error {
  state: string;
  detail: string;
  constructor(state: string, detail: unknown = '') {
    super(state);
    this.name = 'HostError';
    this.state = state;
    this.detail = String(detail);
  }
}

export const reviewsDir = (): string => store.reviewsFolder();

export function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** A review's file, or HostError('review-missing'). The id must be a plain name directly under the reviews folder. */
export function reviewPath(reviewId: unknown): string {
  if (typeof reviewId !== 'string' || !store.NAME.test(reviewId)) {
    throw new HostError('review-missing', typeof reviewId === 'string' ? reviewId : '');
  }
  try {
    const file = path.join(realpathSync(reviewsDir()), reviewId + '.json');
    if (lstatSync(file).isFile()) return file;
  } catch { /* missing */ }
  throw new HostError('review-missing', reviewId);
}

export const reviewIdOf = (file: string): string => path.basename(file).slice(0, -5);

export function readReport(file: string): Report {
  try {
    return store.readReview(file);
  } catch (err) {
    if (err instanceof store.ReviewError) throw new HostError('review-unreadable', err.message.slice(0, 150));
    throw err;
  }
}
