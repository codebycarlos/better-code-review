// Shared setup of since.spec.js and addressed.spec.js: the loaded extension with a stand-in helper and a GitHub page
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = require('./tmp.js');
const H = require('./harness');

const PR_URL = 'https://github.com/acme/widgets/pull/42';
const HEAD = 'a'.repeat(40);
const OLD_HEAD = 'b'.repeat(40);
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const skip = H.skip;

function pw() {
  const tries = [process.env.PRR_PLAYWRIGHT, 'playwright'];
  for (const t of tries.filter(Boolean)) { try { return require(t); } catch (e) { /* next */ } }
  return null;
}

async function launch(scheme = 'light') {
  const lib = pw();
  const profile = tmp.mk('prr-profile-');
  const ext = H.copyExtension();
  const chrome = String(process.env.PRR_CHROME ?? lib.chromium.executablePath());
  const ctx = await lib.chromium.launchPersistentContext(profile, {
    executablePath: chrome, headless: false, colorScheme: scheme, viewport: { width: 1280, height: 900 },
    args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  return ctx;
}

// runs inside the service worker
function installStub(fx) {
  self.__fx = fx;
  self.__calls = [];
  chrome.runtime.sendNativeMessage = (_name, msg, cb) => {
    const f = self.__fx;
    self.__calls.push({ op: msg.op, caller: msg.caller, fields: msg });
    const ok = (extra) => Object.assign({ v: 2, ok: true }, extra);
    const bad = (state, detail) => ({ v: 2, ok: false, state, detail });
    const copy = (value) => JSON.parse(JSON.stringify(value));
    const rev = { id: 'rev-1', key: 'k', head_sha: f.reviewHead, title: 'Add the widget cache' };
    let reply;
    if (msg.op === 'list_reviews') reply = ok({ pick: 'rev-1', reviews: [{ id: 'rev-1', owner: 'acme', repo: 'widgets', pr: '42', head_sha: f.reviewHead, created_at: '2026-12-20T10:00:00Z', findings: 1 }] });
    else if (msg.op === 'get_review') reply = ok({ review: rev, verdict: { decision: 'Comment', counts: {} }, findings: [], next: null, total: 0, skipped: 0 });
    else if (msg.op === 'pending_comments') reply = ok({ key: 'k', comments: [], unavailable: '' });
    else if (msg.op === 'review_status') reply = ok(copy(f.status));
    else if (msg.op === 'github_info') reply = ok({ login: 'secretperson', state: 'OPEN', author: 'someone', head: f.head, own: false, unavailable: '' });
    else if (msg.op === 'addressed') reply = f.addressedDown ? bad(f.addressedDown, 'down') : ok(copy(f.addressed));
    else reply = bad('bad-op', msg.op);
    setTimeout(() => cb(reply), 5);
  };
}

function baseFixture() {
  return {
    head: HEAD,
    reviewHead: OLD_HEAD,
    status: {
      running: null, last: null, preset: 'standard', estimate: { percent: null }, limits: { running: 0, max: 3 }, comments: { on_github: 1, unavailable: '' },
      review: { id: 'rev-1', head_sha: OLD_HEAD, created_at: '2026-12-20T10:00:00Z', findings: 1, matches_head: false, decision: 'Comment', rules: 3 }
    },
    addressed: { login: 'reviewer', head: HEAD, comments: [], total: 0, counts: {}, threads_known: true, unavailable: '' }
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
  const ctx = await launch(scheme);
  const worker = ctx.serviceWorkers()[0];
  const fx = baseFixture();
  if (shape) shape(fx);
  await worker.evaluate(installStub, fx);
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
