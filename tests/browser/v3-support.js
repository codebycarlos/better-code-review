// Shared setup of since.spec.js and switch.spec.js: the loaded extension with the stand-in helper and a GitHub page
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness');
const standIn = require('./helper-stand-in.js');

const PR_URL = 'https://github.com/acme/widgets/pull/42';
const HEAD = 'a'.repeat(40);
const OLD_HEAD = 'b'.repeat(40);
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const skip = H.skip;

function baseFixture() {
  return {
    head: HEAD,
    reviewHead: OLD_HEAD,
    status: { review: standIn.review({ head_sha: OLD_HEAD, findings: 1, matches_head: false, rules: 3 }) }
  };
}

// the Conversation page with submitted and pending review comments added to its discussion
function conversationWith(comments) {
  const html = H.fixture('classic-conversation.html');
  const box = comments.map((c) => '<div class="review-comment js-comment-container' + (c.pending ? ' is-pending' : '') + '" id="' + c.dom + '"><div class="comment-body markdown-body js-comment-body"><p>' + c.text + '</p></div></div>').join('\n');
  return html.replace('<div class="js-discussion">', '<div class="js-discussion">\n' + box);
}

async function session(scheme, shape, options) {
  const given = options ?? {};
  const ctx = await H.launch(scheme);
  const worker = ctx.serviceWorkers()[0];
  const fx = baseFixture();
  if (shape) shape(fx);
  await worker.evaluate(standIn.install, fx);
  await worker.evaluate(standIn.reviews);
  const github = await H.open(ctx, PR_URL, given.html ?? H.fixture('classic-conversation.html'));
  const calls = (op) => worker.evaluate((name) => self.__calls.filter((c) => c.op === name).map((c) => ({ op: c.op, caller: c.caller, fields: c.fields })), op);
  return { ctx, worker, github, calls };
}

async function shoot(page, name, selector) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const target = selector ? page.locator(selector).first() : page;
  await target.screenshot({ path: path.join(SHOTS, name + '.png') });
}

module.exports = { skip, session, shoot, conversationWith, PR_URL, HEAD, OLD_HEAD, SHOTS };
