// The number of each comment on a pull request, so you can name one to your AI agent: "#1 - address, #2 - reword".
//
// Kept in the database, keyed by GitHub node id. A number is never given twice: the row of a deleted comment stays.
import { db, tx } from '../db.ts';
import { NODE } from './shared.ts';

type Numbered = { node_id: string; created_at?: string | null; id?: number | null; number?: number };

/** Sets `number` on each row, oldest comment first for those that have none yet. Returns the next free number. */
export function give(key: PrKey, rows: Numbered[]): number {
  return tx(() => {
    const held = db().query<{ node: string; number: number }, PrKey>(
      'SELECT node, number FROM number WHERE owner = ? AND repo = ? AND pr = ?').all(...key);
    const given = new Map(held.map((h) => [h.node, h.number]));
    let next = held.reduce((top, h) => Math.max(top, h.number), 0) + 1;
    const fresh = new Map(rows.filter((row) => !given.has(row.node_id) && NODE.test(row.node_id)).map((row) => [row.node_id, row]));
    const oldest = [...fresh.values()].sort((a, b) => {
      const x = a.created_at || '', y = b.created_at || '';
      return x < y ? -1 : x > y ? 1 : (a.id || 0) - (b.id || 0);
    });
    const add = db().query('INSERT INTO number VALUES (?, ?, ?, ?, ?)');
    for (const row of oldest) {
      add.run(...key, row.node_id, next);
      given.set(row.node_id, next++);
    }
    for (const row of rows) {
      const number = given.get(row.node_id);
      if (number !== undefined) row.number = number;
    }
    return next;
  });
}
