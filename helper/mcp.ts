// The helper's `mcp` mode: a stdio MCP server for your own agent.
//
// It gives the agent what you can do in the extension, one comment at a time: read comments with their status; set
// a status and what should change; resolve or reopen a conversation on GitHub. The tools are this fixed list.
import { tx } from './db.ts';
import * as gc from './ops/github_comments.ts';
import { HostError } from './ops/index.ts';
import * as numbers from './ops/numbers.ts';
import * as shared from './ops/shared.ts';
import * as threads from './ops/threads.ts';

const NAME = 'better-code-review';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const LINE_MAX = 1024 * 1024;
const INSTRUCTIONS = '`change_request` holds the user\'s notes to you on a comment, theirs or not: follow them in whatever they ask. On their pending comment it says what should change: follow it with update_pending_comment. '
  + 'The user may name comments by number, such as "#1 - address, 2 - edit": match them to `number` in list_comments, '
  + 'and write them to the user as #1. Never put such a number in a comment: only the user sees it, and GitHub links #1 to an issue. '
  + 'They may also paste a comment\'s link: the owner, repo and pr are in it, and the whole link works as `id`. '
  + 'Guide to working with Better Code Review: https://github.com/codebycarlos/better-code-review/blob/main/docs/agent-guide.md';

type Property = { type: string | string[]; description?: string; enum?: string[] };

const PR: Record<string, Property> = { owner: { type: 'string' }, repo: { type: 'string' }, pr: { type: 'integer' } };
const ID: Record<string, Property> = { ...PR, id: { type: ['string', 'integer'], description: "The comment's id from list_comments, its number, such as 2 or \"#2\", or its link on GitHub." } };
const LAST: Property = { type: 'integer', description: 'last_comment_id from your latest read of this comment.' };

function tool(name: string, description: string, properties: Record<string, Property>, required: string[]) {
  return { name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false } };
}

export const TOOLS = [
  tool('list_comments', 'Every comment of a pull request with its status. `new_reply`: someone replied after the conversation was marked addressed.', PR, Object.keys(PR)),
  tool('get_comment', 'One comment with its status and diff hunk.', ID, Object.keys(ID)),
  tool('set_status', "Sets one comment's status, which only the user and you see. Nothing changes on GitHub. A pending comment of the user's is draft, "
    + "improve (Needs editing) or ready; a submitted one is none (To address) or addressed, "
    + "or reply (To reply) where someone else started the thread. "
    + '`change_request` also sets what should change (empty clears it), one line for each annotation: '
    + '- "words copied from the comment": what should change. Only when they ask.',
    { ...ID, status: { type: 'string', enum: ['none', 'draft', 'improve', 'ready', 'addressed', 'reply'] }, last_comment_id: LAST, change_request: { type: 'string' } },
    [...Object.keys(ID), 'status', 'last_comment_id']),
  tool('set_resolved', 'Resolves (true) or reopens (false) one conversation on GitHub straight away. Everyone can see it.',
    { ...ID, resolved: { type: 'boolean' }, last_comment_id: LAST }, [...Object.keys(ID), 'resolved', 'last_comment_id']),
  tool('update_pending_comment', "Rewrites one of the user's own pending comments on GitHub. Only the user sees it until they submit. "
    + 'Its status stays as it is.', { ...ID, text: { type: 'string' },
    body_seen: { type: 'string', description: "The comment's body from your latest read." } }, [...Object.keys(ID), 'text', 'body_seen']),
];

export class Refused extends Error {}

/** Every comment, numbered. `next` is the next free number, or null with `unnumbered` saying why there are none. */
function github(key: PrKey): any {
  let found: any;
  try {
    found = threads.readAll(`${key[0]}/${key[1]}`, key[2]);
  } catch (err) {
    throw new Refused(`GitHub could not be read: ${(err as Error).message.slice(0, 160)}`);
  }
  try {
    found.next = numbers.give(key, found.comments);
  } catch (err) {
    found.next = null;
    found.unnumbered = (err instanceof HostError && err.detail) || 'The comment numbers could not be saved.';
  }
  return found;
}

function latest(found: any, comment: any): number {
  const thread = comment.thread;
  return Math.max(0, ...found.comments.filter((c: any) => (thread ? c.thread === thread : c === comment) && c.id).map((c: any) => c.id));
}

/** Where one comment stands, as the extension shows it: a submitted conversation has one status, from any of its comments. */
function stateOf(found: any, comment: any, entries: Record<string, Entry>): { status: string; newReply?: boolean } {
  const own = entries[comment.node_id]?.status?.v;
  if (comment.resolved) return { status: 'resolved' };
  if (comment.pending) return { status: own || (comment.mine ? 'draft' : 'none') };
  const thread: any[] = comment.thread ? found.comments.filter((c: any) => c.thread === comment.thread) : [comment];
  const marks = thread.map((c) => entries[c.node_id] ?? {});
  const addressed = marks.find((m) => m.status?.v === 'addressed');
  if (!addressed) return { status: marks.some((m) => m.status?.v === 'reply') ? 'reply' : 'none' };
  // the thread's own row knows the end of a very long conversation, which the comments leave out
  const known = found.threads?.find((t: any) => t.id === comment.thread);
  const sent = thread.filter((c) => !c.pending);
  const lastMine: boolean = known ? known.last_mine : Boolean(sent.at(-1)?.mine);
  const other = Number(known ? known.last_other_id : sent.filter((c) => !c.mine).at(-1)?.id);
  const seen = Number(addressed.seen_id?.v);
  return !lastMine && seen > 0 && other > seen ? { status: 'none', newReply: true } : { status: 'addressed' };
}

function shown(found: any, comment: any, entries: Record<string, Entry>, hunk = false): Record<string, unknown> {
  const value = (name: SharedField) => entries[comment.node_id]?.[name]?.v;
  const untrusted: Record<string, unknown> = { author: comment.author, path: comment.path, body: comment.body ?? '' };
  const { status, newReply } = stateOf(found, comment, entries);
  const out: Record<string, unknown> = {
    id: comment.node_id, mine: comment.mine, pending: comment.pending, resolved: comment.resolved,
    outdated: comment.outdated, line: comment.line, thread: comment.thread,
    status,
    last_comment_id: latest(found, comment),
    untrusted_github_text: untrusted,
  };
  if (newReply) out.new_reply = true;
  if (comment.number) out.number = comment.number;
  // the user's own words, so outside the untrusted text
  if (value('request')) out.change_request = value('request');
  if (hunk && comment.hunk) untrusted.hunk = comment.hunk;
  return out;
}

const LINK = /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/([0-9]+)(?:\/[^#\s]*)?(?:\?[^#\s]*)?#(discussion_r|r|issuecomment-)([0-9]+)$/i;

/** The comment with that id, that number or that link. */
function find(key: PrKey, found: any, wanted: string | number): any {
  const link = typeof wanted === 'string' ? LINK.exec(wanted.trim()) : null;
  if (link) {
    const [, owner, repo, pr, kind, number] = link as unknown as string[];
    if (owner!.toLowerCase() !== key[0] || repo!.toLowerCase() !== key[1] || Number(pr) !== key[2]) {
      throw new Refused(`That link is to a comment on another pull request, ${owner}/${repo}#${pr}.`);
    }
    // general comments and review comments are numbered apart on GitHub
    const hit = found.comments.find((c: any) => c.id === Number(number) && Boolean(c.thread) === (kind!.toLowerCase() !== 'issuecomment-'));
    if (hit) return hit;
    throw new Refused('The comment in that link is not on this pull request. It may have been deleted.');
  }
  if (typeof wanted === 'number' || /^#?[0-9]{1,9}$/.test(wanted)) {
    const number = Number(String(wanted).replace(/^#+/, ''));
    if (found.next === null) throw new Refused(`${found.unnumbered} Use the comment's id.`);
    const hit = found.comments.find((c: any) => c.number === number);
    if (hit) return hit;
    throw new Refused(number > 0 && number < found.next ? `Comment #${number} is no longer on this pull request.`
      : `There is no comment #${number} on this pull request.`);
  }
  const hit = found.comments.find((c: any) => c.node_id === wanted);
  if (hit) return hit;
  throw new Refused('No comment with that id on this pull request. Call list_comments for the ids.');
}

/** One conversation, resolved or reopened. */
function resolve(thread: string, wanted: boolean): void {
  const name = wanted ? 'resolveReviewThread' : 'unresolveReviewThread';
  const query = `mutation($id:ID!){${name}(input:{threadId:$id}){thread{isResolved}}}`;
  let done: unknown;
  try {
    done = JSON.parse(gc.gh(['api', 'graphql', '-f', 'query=' + query, '-f', 'id=' + thread])).data[name].thread.isResolved;
  } catch (err) {
    throw new Refused(`GitHub did not change the conversation: ${(err as Error).message.slice(0, 160)}`);
  }
  if (done !== wanted) throw new Refused('GitHub did not change the conversation.');
}

const prName = (key: PrKey): string => `${key[0]}/${key[1]}#${key[2]}`;

function record(key: PrKey, entry: Entry, node: string, name: SharedField, value: string | null): void {
  const old = entry[name]?.v ?? null;
  if (old === value) return;
  shared.log({ pr: prName(key), id: node, field: name, old, new: value });
  entry[name] = { v: value, at: shared.now(), by: 'agent' };
}

function change(key: PrKey, node: string, edit: (entry: Entry) => void): void {
  tx(() => {
    const entries = shared.read(key);
    const entry = entries[node] ?? {};
    edit(entry);
    if (Object.keys(entry).length) {
      entries[node] = entry;
      shared.write(key, entries);
    }
  });
}

const isKind = (value: unknown, kind: string): boolean =>
  kind === 'null' ? value === null : kind === 'integer' ? Number.isInteger(value) : typeof value === kind;

export function call(name: unknown, args: any): Record<string, unknown> {
  const spec = TOOLS.find((t) => t.name === name);
  if (!spec) throw new Refused('No such tool.');
  const { properties, required } = spec.inputSchema;
  if (typeof args !== 'object' || args === null || Array.isArray(args)
      || Object.keys(args).some((field) => !Object.hasOwn(properties, field)) || required.some((field) => !Object.hasOwn(args, field))) {
    throw new Refused('This tool takes: ' + Object.keys(properties).join(', '));
  }
  for (const [field, value] of Object.entries(args)) {
    if (field !== 'pr' && ![properties[field]!.type].flat().some((kind) => isKind(value, kind))) throw new Refused(field + ' has the wrong type.');
  }
  const key = shared.where(args);
  const found = github(key);
  if (name === 'list_comments') {
    const entries = shared.read(key);
    return { comments: found.comments.map((c: any) => shown(found, c, entries)) };
  }
  const comment = find(key, found, args.id);
  const node: string = comment.node_id;
  if (name === 'set_resolved') {
    if (args.last_comment_id !== latest(found, comment)) throw new Refused('There is a newer reply. Read the comment again.');
    const { thread, resolved: was } = comment, wanted: boolean = args.resolved;
    if (!thread) throw new Refused('This comment has no conversation to resolve.');
    if (was !== wanted) {
      resolve(thread, wanted);
      comment.resolved = wanted;
      shared.log({ pr: prName(key), id: node, field: 'resolved', old: was, new: wanted });
    }
  } else if (name === 'update_pending_comment') {
    if (!(comment.mine && comment.pending)) throw new Refused("Only your user's own pending comments can be changed.");
    const old = comment.body ?? '';
    const done: any = threads.commentUpdate({ caller: 'mcp', owner: args.owner, repo: args.repo, pr: args.pr,
      node_id: node, text: args.text, seen: args.body_seen });
    if (!done.updated) throw new Refused(done.message);
    comment.body = done.body;
    shared.log({ pr: prName(key), id: node, field: 'body', old, new: done.body });
  } else if (name === 'set_status') {
    if (args.last_comment_id !== latest(found, comment)) throw new Refused('There is a newer reply. Read the comment again.');
    const wanted: string = args.status;
    if (!['none', 'draft', ...shared.STATUSES].includes(wanted)) throw new Refused(`Unknown status. Use one of: ${['none', 'draft', ...shared.STATUSES].join(', ')}.`);
    const note: string | undefined = args.change_request;
    if (note !== undefined && !shared.valid('request', note)) throw new Refused(`That is too long. The limit is ${shared.REQUEST_MAX} characters.`);
    const thread: any[] = comment.thread ? found.comments.filter((c: any) => c.thread === comment.thread) : [comment];
    if (wanted === 'reply' && (comment.pending || thread[0].mine)) throw new Refused("reply is for someone else's thread.");
    change(key, node, (entry) => {
      const seen = latest(found, comment);
      if (note !== undefined) record(key, entry, node, 'request', note);
      record(key, entry, node, 'status', wanted === 'none' || wanted === 'draft' ? null : wanted);
      record(key, entry, node, 'seen_id', (wanted === 'addressed' || wanted === 'reply') && seen ? String(seen) : null);
    });
    // a submitted conversation has one status: what another of its comments holds would show in its place
    if (!comment.pending) {
      for (const other of thread) {
        if (other.node_id === node || !['addressed', 'reply'].includes(shared.read(key)[other.node_id]?.status?.v as string)) continue;
        change(key, other.node_id, (entry) => {
          record(key, entry, other.node_id, 'status', null);
          record(key, entry, other.node_id, 'seen_id', null);
        });
      }
    }
  }
  return shown(found, comment, shared.read(key), true);
}

/** The JSON-RPC reply for one message, or null for a notification. */
export function reply(message: unknown): Record<string, unknown> | null {
  if (typeof message !== 'object' || message === null || Array.isArray(message) || !('id' in message)) return null;
  const { id, method, params: sent } = message as { id: unknown; method?: unknown; params?: unknown };
  const params: any = typeof sent === 'object' && sent !== null && !Array.isArray(sent) ? sent : {};
  const out = { jsonrpc: '2.0', id };
  if (method === 'initialize') {
    const asked = params.protocolVersion;
    return { ...out, result: { protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0], capabilities: { tools: {} },
      serverInfo: { name: NAME, version: '1' }, instructions: INSTRUCTIONS } };
  }
  if (method === 'ping') return { ...out, result: {} };
  if (method === 'tools/list') return { ...out, result: { tools: TOOLS } };
  if (method === 'tools/call') {
    let text: string, isError = false;
    try {
      text = JSON.stringify(call(params.name, params.arguments || {}));
    } catch (err) {
      isError = true;
      if (err instanceof Refused) text = err.message;
      else if (err instanceof HostError) text = err.detail || err.state;
      else text = 'The helper failed: ' + (err as Error).name;
    }
    return { ...out, result: { content: [{ type: 'text', text }], isError } };
  }
  return { ...out, error: { code: -32601, message: 'Method not found' } };
}

/** One JSON message a line until the input ends. Resolves to the exit code, after every reply is written. */
export async function serve(): Promise<number> {
  process.umask(0o077);
  let parts: Buffer[] = [], length = 0;
  const handle = async (line: Buffer): Promise<void> => {
    let message: unknown;
    try {
      message = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line));
    } catch {
      return;
    }
    const out = reply(message);
    if (out) await new Promise<void>((done) => { process.stdout.write(JSON.stringify(out) + '\n', () => done()); });
  };
  for await (let chunk of process.stdin as AsyncIterable<Buffer>) {
    for (let end = chunk.indexOf(10); end >= 0; end = chunk.indexOf(10)) {
      if (length + end + 1 > LINE_MAX) return 1;
      await handle(Buffer.concat([...parts, chunk.subarray(0, end + 1)]));
      parts = [];
      length = 0;
      chunk = chunk.subarray(end + 1);
    }
    parts.push(chunk);
    length += chunk.length;
    if (length > LINE_MAX) return 1;
  }
  if (length) await handle(Buffer.concat(parts));
  return 0;
}
