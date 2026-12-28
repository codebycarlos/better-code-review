// When a thread marked Addressed has a newer reply. The mark keeps the number of the latest comment you had seen; GitHub's
// numbers only grow, so this still works after that comment is deleted.
interface PrrMarkRow { id?: unknown; mine?: boolean; pending?: boolean }
declare var PRR_MARKS: {
  latest(thread: PrrMarkRow[]): string | null;
  newReply(kept: { status?: string | null; seen_id?: string | null } | null | undefined, thread: PrrMarkRow[]): boolean;
};
(function (root: typeof globalThis) {
  'use strict';
  const numberOf = (id: unknown) => (/^[0-9]{1,15}$/.test(String(id)) ? Number(id) : 0);

  // The number to save as `seen_id` with Addressed, or null. A pending comment gets left out: nobody else has seen it.
  function latest(thread: PrrMarkRow[]) {
    const top = Math.max(0, ...thread.filter((row) => !row.pending).map((row) => numberOf(row.id)));
    return top ? String(top) : null;
  }

  // Whether someone else replied after the thread was marked. A mark with no number says nothing about replies.
  function newReply(kept: { status?: string | null; seen_id?: string | null } | null | undefined, thread: PrrMarkRow[]) {
    const seen = kept && kept.status === 'addressed' ? numberOf(kept.seen_id) : 0;
    return !!seen && thread.some((row) => !row.pending && !row.mine && numberOf(row.id) > seen);
  }

  root.PRR_MARKS = { latest, newReply };
})(self);
