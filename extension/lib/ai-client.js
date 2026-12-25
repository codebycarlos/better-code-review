// Improve and Ask AI as background jobs, with no screen code. A content script calls start, wait, cancel and find; the service worker
// calls request to turn what the page sent into the helper's ai_start fields, so that a page never supplies a prompt.
(function (root) {
  'use strict';
  if (root.PRR_AI) return;
  const ENDED = ['done', 'failed', 'cancelled', 'gone'];

  // input: {kind: 'improve' | 'ask' | 'reply' | 'replies' | 'addressed', comment, owner, repo, pr, again, ...what the prompt of that kind takes}
  function request(input, soundsLike) {
    const kind = input.kind;
    if (!['improve', 'ask', 'reply', 'replies', 'addressed'].includes(kind)) throw new Error('Unknown AI action.');
    const fields = { kind, comment: String(input.comment), owner: input.owner, repo: input.repo, pr: input.pr, again: input.again === true };
    if (kind === 'improve') {
      fields.prompt = root.PRR_PROMPTS.improve({ body: input.body, instruction: input.instruction, sounds_like: soundsLike, facts: input.facts });
      fields.about = JSON.stringify({ body: String(input.body || ''), instruction: String(input.instruction || '') });
    } else if (kind === 'reply') fields.prompt = root.PRR_PROMPTS.reply(input.facts, { sounds_like: soundsLike });
    else if (kind === 'replies') fields.prompt = root.PRR_PROMPTS.replies(input.list, { sounds_like: soundsLike });
    else if (kind === 'addressed') fields.prompt = root.PRR_PROMPTS.addressed(input.facts);
    else {
      fields.prompt = root.PRR_PROMPTS.ask(input);
      // with no commit to read there is no code to add, and the answer may then name no line
      const head = /^[0-9a-f]{40}$/.test(input.head) ? input.head : '';
      if (head) fields.code = { head, path: input.path || '', line: input.line || input.start_line || null, diff_hunk: String(input.diff_hunk || '').slice(0, 20000) };
      fields.about = JSON.stringify({ question: String(input.question || ''), head });
    }
    return fields;
  }

  function viaWorker(op, fields) {
    const contract = root.PRR_CONTRACT;
    return new Promise((resolve) => {
      const fail = (detail) => resolve({ ok: false, state: 'host-error', detail: String(detail).slice(0, 200) });
      try {
        root.chrome.runtime.sendMessage({ v: contract.version, type: contract.message.ROW_OP, op, fields }, (reply) => {
          const err = root.chrome.runtime.lastError;
          if (err) fail(err.message); else if (!reply) fail('The extension sent no reply.'); else resolve(reply);
        });
      } catch (e) { fail(e); }
    });
  }

  function client(send, pause) {
    const sleep = pause || ((ms) => new Promise((done) => root.setTimeout(done, ms)));
    const available = () => send('ai_result', {}).then((r) => r.ok === true && r.answer_command === 'ok');
    const start = (input) => send('ai_start', input);
    const cancel = (job) => send('ai_cancel', { job });
    const find = (kind, comment) => send('ai_result', { kind, comment: String(comment) }).then((r) => (r.ok && r.job ? r : null));
    // Asks once a second until the job ends. Three failed asks in a row end it. `stopped()` true ends the asking, not the job.
    async function wait(job, options) {
      const { onState, stopped } = options || {};
      let failures = 0;
      for (;;) {
        if (stopped && stopped()) return null;
        const reply = await send('ai_result', { job });
        failures = reply.ok ? 0 : failures + 1;
        if (failures >= 3) return reply;
        if (reply.ok) {
          if (onState) onState(reply.job_state);
          if (ENDED.includes(reply.job_state)) return reply;
        }
        // slower while the job waits its turn, and slower still when nobody is looking
        await sleep(root.document && root.document.hidden ? 5000 : reply.ok && reply.job_state === 'waiting' ? 3000 : 1000);
      }
    }
    return { available, start, wait, cancel, find };
  }

  // runs at most `max` of the tasks given to it at once, the rest in order
  function limit(max) {
    let open = 0;
    const waiting = [];
    const next = () => {
      if (open >= max || !waiting.length) return;
      const { task, done, fail } = waiting.shift();
      open++;
      Promise.resolve().then(task).then(done, fail).finally(() => { open--; next(); });
    };
    return (task) => new Promise((done, fail) => { waiting.push({ task, done, fail }); next(); });
  }

  // one queue for every "all" button, so that the helper's own queue is never filled
  root.PRR_AI = Object.assign({ request, client, limit, bulk: limit(6) }, client(viaWorker));
})(typeof self === 'undefined' ? globalThis : self);
