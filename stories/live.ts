// Stories that take the real reply and agent code to a state: page.ts draws with content/reply.js, ai.js and agent.js, and
// these answer in place of the helper and the agent.
import { screen, comment, file, seen, wired, type Answer, type Sent } from './page.ts';

export const HEAD = 'a'.repeat(40);
const CLAUDE = { ok: true, ai: { state: 'ready', name: 'Claude', jobs: ['reply', 'check', 'improve', 'explain', 'address'] } };

export const live = (name: string, answer: Answer, ...children: (Node | null)[]) => wired(screen(name, ...children), async (message, rows) => {
  const said = await answer(message, rows);
  if (said !== undefined) return said;
  if (message.type === 'ai.hello') return CLAUDE;
  if (message.type === 'ai.addresses') return { ok: true, output: { runs: [] } };
  if (message.op === 'reply_drafts') return { ok: true, drafts: {} };
  if (message.op === 'since_check') return { ok: true, head: HEAD, new_commits: 0, comments: {} };
  return undefined;
}, true);

// one comment on its file, with those answers
export const one = (made: Parameters<typeof comment>[0], answer: Answer) => () => live('live', answer, file('src/cart/total.ts', comment({ convention: null, ...made })));

// what the helper reads about the comments asked for; `missing` is why it could not read one
export const facts = (message: Sent, rows: Parameters<Answer>[1], missing?: string) => ({ ok: true, viewer: 'you', head: HEAD,
  facts: Object.fromEntries((message.fields.comment_ids as number[]).map((id) => {
    const row = rows.find((r) => r.id === id)!;
    return [String(id), missing ? { id, missing, thread: [] } : { id, path: 'src/cart/total.ts', line: 12, thread: [{ author: 'sam-k', body: row.body }] }];
  })) });

// an agent job that has finished
export const finished = (results: object[], applied?: object) => ({ ok: true, state: 'done', result: { ok: true, output: { results }, applied } });

export const until = async (done: () => unknown) => {
  for (let tries = 0; tries < 200; tries++) {
    if (done()) return;
    await new Promise((next) => setTimeout(next, 25));
  }
  throw new Error('the story did not reach its state');
};

// the comment drawn, once the agent has said what it can do
export async function drawn(canvas: HTMLElement) {
  const found = await seen(canvas, '.gh-comment') as HTMLElement;
  await until(() => self.PRR && (self.PRR.reply.flags().check || self.PRR.ai.flags().improve));
  return 'c' + (found as unknown as { story: { id: number } }).story.id;
}

export const click = async (canvas: HTMLElement, selector: string) => ((await seen(canvas, selector)) as HTMLElement).click();

export async function type(canvas: HTMLElement, words: string) {
  const box = await seen(canvas, 'textarea') as HTMLTextAreaElement;
  box.value = words;
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

// a dialog's go button takes only real presses, so a story says yes for the person: the next question `act` asks is agreed to
type Confirm = { ask(options: { run?: () => unknown }): Promise<boolean> };
export async function saidYes(confirm: Confirm, act: () => unknown) {
  const ask = confirm.ask;
  confirm.ask = async (options) => { confirm.ask = ask; await options.run?.(); return true; };
  await act();
}
