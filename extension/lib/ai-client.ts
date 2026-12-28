// Improve and Ask AI as background jobs, with no screen code. A content script calls start, wait, cancel and find; the service worker
// calls request to turn what the page sent into the helper's ai_start fields, so that a page never supplies a prompt.
interface PrrAiInput {
  kind: string; comment?: unknown; owner?: string; repo?: string; pr?: number | string; again?: boolean;
  body?: any; instruction?: any; facts?: any; list?: any; question?: any; head?: string; path?: string;
  line?: number | null; start_line?: number | null; diff_hunk?: string; [key: string]: any;
}
interface PrrAiFields {
  kind: string; comment: string; owner?: string; repo?: string; pr?: number | string; again: boolean;
  prompt?: string; about?: string; code?: { head: string; path: string; line: number | null; diff_hunk: string };
}
interface PrrAiReply { ok: boolean; state?: string; detail?: string; answer_command?: string; job?: string; job_state?: string; [key: string]: any }
interface PrrAiWait { onState?: (state: string) => void; stopped?: () => boolean }
interface PrrAiJobs {
  available(): Promise<boolean>;
  start(input: Record<string, unknown>): Promise<PrrAiReply>;
  wait(job: string, options?: PrrAiWait): Promise<PrrAiReply | null>;
  cancel(job: string): Promise<PrrAiReply>;
  find(kind: string, comment: unknown): Promise<PrrAiReply | null>;
}
declare var PRR_AI: PrrAiJobs & {
  request(input: PrrAiInput, soundsLike?: string, prompts?: Record<string, string>): PrrAiFields;
  client(send: (op: string, fields: Record<string, unknown>) => Promise<PrrAiReply>, pause?: (ms: number) => unknown): PrrAiJobs;
  limit(max: number): <T>(task: () => T | PromiseLike<T>) => Promise<T>;
  bulk<T>(task: () => T | PromiseLike<T>): Promise<T>;
};
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_AI) return;
  const ENDED = ['done', 'failed', 'cancelled', 'gone'];

  // input: {kind: 'improve' | 'ask' | 'reply' | 'replies' | 'addressed', comment, owner, repo, pr, again, ...what the prompt of that kind takes}
  function request(input: PrrAiInput, soundsLike?: string, prompts?: Record<string, string>) {
    const kind = input.kind;
    if (!['improve', 'ask', 'reply', 'replies', 'addressed'].includes(kind)) throw new Error('Unknown AI action.');
    const fields: PrrAiFields = { kind, comment: String(input.comment), owner: input.owner, repo: input.repo, pr: input.pr, again: input.again === true };
    if (kind === 'improve') {
      fields.prompt = root.PRR_PROMPTS.improve({ body: input.body, instruction: input.instruction, sounds_like: soundsLike, facts: input.facts }, prompts);
      fields.about = JSON.stringify({ body: String(input.body || ''), instruction: String(input.instruction || '') });
    } else if (kind === 'reply') fields.prompt = root.PRR_PROMPTS.reply(input.facts, { sounds_like: soundsLike, prompts });
    else if (kind === 'replies') fields.prompt = root.PRR_PROMPTS.replies(input.list, { sounds_like: soundsLike, prompts });
    else if (kind === 'addressed') fields.prompt = root.PRR_PROMPTS.addressed(input.facts, prompts);
    else {
      fields.prompt = root.PRR_PROMPTS.ask(input, prompts);
      // with no commit to read there is no code to add, and the answer may then name no line
      const head = /^[0-9a-f]{40}$/.test(input.head!) ? input.head! : '';
      if (head) fields.code = { head, path: input.path || '', line: input.line || input.start_line || null, diff_hunk: String(input.diff_hunk || '').slice(0, 20000) };
      fields.about = JSON.stringify({ question: String(input.question || ''), head });
    }
    return fields;
  }

  function viaWorker(op: string, fields: Record<string, unknown>) {
    const contract = root.PRR_CONTRACT;
    if (root.PRR_SWITCH && root.PRR_SWITCH.gone && root.PRR_SWITCH.gone()) return root.PRR_SWITCH.never<PrrAiReply>();
    return new Promise<PrrAiReply>((resolve) => {
      const fail = (detail: unknown) => resolve({ ok: false, state: 'host-error', detail: String(detail).slice(0, 200) });
      try {
        root.chrome.runtime.sendMessage({ v: contract.version, type: contract.message.ROW_OP, op, fields }, (reply: PrrAiReply | undefined) => {
          const err = root.chrome.runtime.lastError;
          if (err) fail(err.message); else if (!reply) fail('The extension sent no reply.'); else resolve(reply);
        });
      } catch (e) { fail(e); }
    });
  }

  function client(send: (op: string, fields: Record<string, unknown>) => Promise<PrrAiReply>, pause?: (ms: number) => unknown): PrrAiJobs {
    const sleep = pause || ((ms: number) => new Promise((done) => root.setTimeout(done, ms)));
    const available = () => send('ai_result', {}).then((r) => r.ok === true && r.answer_command === 'ok');
    const start = (input: Record<string, unknown>) => send('ai_start', input);
    const cancel = (job: string) => send('ai_cancel', { job });
    const find = (kind: string, comment: unknown) => send('ai_result', { kind, comment: String(comment) }).then((r) => (r.ok && r.job ? r : null));
    // Asks once a second until the job ends. Three failed asks in a row end it. `stopped()` true ends the asking, not the job.
    async function wait(job: string, options?: PrrAiWait) {
      const { onState, stopped }: PrrAiWait = options || {};
      let failures = 0;
      for (;;) {
        if (stopped && stopped()) return null;
        const reply = await send('ai_result', { job });
        failures = reply.ok ? 0 : failures + 1;
        if (failures >= 3) return reply;
        if (reply.ok) {
          if (onState) onState(reply.job_state!);
          if (ENDED.includes(reply.job_state!)) return reply;
        }
        // slower while the job waits its turn, and slower still when nobody is looking
        await sleep(root.document && root.document.hidden ? 5000 : reply.ok && reply.job_state === 'waiting' ? 3000 : 1000);
      }
    }
    return { available, start, wait, cancel, find };
  }

  // runs at most `max` of the tasks given to it at once, the rest in order
  function limit(max: number) {
    let open = 0;
    const waiting: { task: () => unknown; done: (value: any) => void; fail: (error: unknown) => void }[] = [];
    const next = () => {
      if (open >= max || !waiting.length) return;
      const { task, done, fail } = waiting.shift()!;
      open++;
      Promise.resolve().then(task).then(done, fail).finally(() => { open--; next(); });
    };
    return <T>(task: () => T | PromiseLike<T>) => new Promise<T>((done, fail) => { waiting.push({ task, done, fail }); next(); });
  }

  // one queue for every "all" button, so that the helper's own queue is never filled
  root.PRR_AI = Object.assign({ request, client, limit, bulk: limit(6) }, client(viaWorker));
})(typeof self === 'undefined' ? globalThis : self);
