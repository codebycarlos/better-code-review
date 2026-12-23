// Help in GitHub's Submit review dialog, and only there: the anchor asks for the dialog's review choices, so an inline comment
// (a dialog with a text box too) never gets it, and each pass removes any help found outside the open dialog.
// It never presses Submit review and never picks a review type: the only thing it does to GitHub's controls is fill the empty
// summary box, and only when the reviewer presses "Insert AI summary". It then reads the box back and says so only when the
// text is there; when the page put the box back, it offers "Copy summary". data-prr-submit-state on <html> says what happened.
(function (PRR) {
  'use strict';
  if (PRR.submit) return;
  const A = PRR.anchors, S = A.submit;
  const html = document.documentElement;
  const HELP = 'prr-submit-help';
  const SETTLE_MS = 300;
  const READ_BACK_MS = 150;
  const ABOUT = 'Your AI reviewer wrote a summary of this review. Insert it into the box above, then edit it. Nothing is submitted.';
  const CACHE_MS = 60000;
  const TYPES = { comment: 'Comment', approve: 'Approve', requestchanges: 'Request changes' };
  const info = new WeakMap();
  // per help element: the box it fills, and what pressing its button came to ('filled' or 'insert-failed')
  const boxFor = new WeakMap(), outcome = new WeakMap();
  const API = (PRR.submit = {});
  let cache = { key: '', at: 0, reply: null }, running = false, again = false;

  const flat = (text) => (text == null ? '' : String(text)).toLowerCase().replace(/[^a-z]+/g, '');
  function state(name, detail) {
    html.dataset.prrSubmitState = name;
    if (detail) html.dataset.prrSubmitDetail = JSON.stringify(detail); else delete html.dataset.prrSubmitDetail;
  }
  state('idle');

  async function reviewFor(ctx) {
    const key = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    const fresh = [cache.key === key, Date.now() - cache.at < CACHE_MS].every(Boolean);
    if (fresh) return cache.reply;
    let reply = null;
    try {
      reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.LOAD, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, head: A.head() });
    } catch (e) { reply = null; }
    const good = reply ? reply.ok === true : false;
    cache = { key, at: Date.now(), reply: good ? reply : null };
    return cache.reply;
  }

  const OWN = 'This is your pull request, so GitHub only allows Comment.';
  const owned = new Map();

  async function ownPull(ctx) {
    const key = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    if (owned.has(key)) return owned.get(key);
    let reply = null;
    try {
      reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.ROW_OP ?? 'row.op', op: PRR.contract.op.GITHUB_INFO, fields: { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr } });
    } catch (e) { reply = null; }
    if (!reply || reply.ok !== true) return false;
    owned.set(key, reply.own === true);
    return reply.own === true;
  }

  function summaryOf(reply) {
    const own = reply.review ? reply.review.summary : '';
    const given = typeof own === 'string' ? own : '';
    const text = given ? given : reply.summary;
    return PRR.clean(typeof text === 'string' ? text : '', 6000);
  }

  function suggestedOf(reply) {
    const key = flat(reply.verdict ? reply.verdict.decision : '');
    if (key === 'reject') return 'requestchanges';
    return TYPES[key] ? key : '';
  }

  function radioKey(radio) {
    const labels = radio.labels ? Array.from(radio.labels) : [];
    const label = labels[0] ? labels[0] : radio.closest('label');
    const words = flat(label ? label.textContent : radio.getAttribute('aria-label'));
    const found = Object.keys(TYPES).find((k) => words.startsWith(k));
    if (found) return found;
    const value = flat(radio.value);
    if (value === 'reject') return 'requestchanges';
    return TYPES[value] ? value : '';
  }

  // the dialog's own summary box, never a text box outside the dialog
  function boxOf(dialog) {
    const box = S.box(dialog);
    return [!!box, box ? dialog.contains(box) : false].every(Boolean) ? box : null;
  }

  // the throwaway element: does GitHub's own redraw leave an addition at the help's place alone (U2)
  async function survives(after) {
    const probe = document.createElement('span');
    probe.hidden = true;
    probe.setAttribute('data-prr-probe', '1');
    const parent = after.parentNode;
    after.insertAdjacentElement('afterend', probe);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    const kept = [probe.isConnected, probe.parentNode === parent].every(Boolean);
    probe.remove();
    return kept;
  }

  function fill(box, text) {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const lines = (text) => String(text).replace(/\r\n?/g, '\n');
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function build(dialog, box, summary, suggested, radios, own) {
    const wrap = PRR.el('div', HELP);
    const about = PRR.el('span', 'prr-submit-about', ABOUT);
    const press = PRR.el('button', 'prr-btn Button Button--small Button--secondary', "Insert AI summary");
    press.type = 'button';
    const copy = PRR.el('button', 'prr-btn prr-submit-copy Button Button--small Button--secondary', 'Copy summary');
    copy.type = 'button';
    copy.hidden = true;
    const line = PRR.el('span', 'prr-submit-suggests');
    const status = PRR.el('span', 'prr-submit-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const names = radios.map(radioKey);
    const offered = names.length === 0 ? true : names.includes(suggested);
    if (own) line.textContent = OWN;
    else if ([!!suggested, offered].every(Boolean)) line.textContent = 'AI review suggests: ' + TYPES[suggested];
    wrap.append(about, press, copy, line, status);
    const empty = () => box.value.trim() === '';
    const refresh = () => {
      press.hidden = ![!!summary, empty()].every(Boolean);
      about.hidden = press.hidden;
      line.hidden = !line.textContent;
      wrap.hidden = [press.hidden, copy.hidden, line.hidden, !status.textContent].every(Boolean);
    };
    refresh();
    box.addEventListener('input', refresh);
    const say = (text, name) => { status.textContent = text; outcome.set(wrap, name); state(name); refresh(); };
    press.addEventListener('click', async (e) => {
      if (![e.isTrusted, empty()].every(Boolean)) return;
      // the box the help was built for has left the dialog: the next pass draws the help again for the one that is there
      if (![box.isConnected, dialog.contains(box), dialog.contains(wrap)].every(Boolean)) { schedule(); return; }
      fill(box, summary);
      box.focus();
      // a box the page controls can show the text and put its own back a moment later, so the box is read once it has settled
      await wait(READ_BACK_MS);
      if (lines(box.value) === lines(summary)) { copy.hidden = true; say('Inserted. Nothing was submitted.', 'filled'); return; }
      copy.hidden = false;
      say('Could not insert the summary. Use Copy summary.', 'insert-failed');
    });
    copy.addEventListener('click', async (e) => {
      if (!e.isTrusted) return;
      let done = true;
      try { await navigator.clipboard.writeText(summary); } catch (err) { done = false; }
      status.textContent = done ? 'Copied. Paste it into the box above.' : 'Could not copy the summary.';
    });
    boxFor.set(wrap, box);
    return wrap;
  }

  // Help anywhere but in the open Submit review dialog is removed: none is drawn there, and a dialog GitHub closed or drew again leaves none behind.
  function sweep(dialog) {
    document.querySelectorAll('.' + HELP).forEach((node) => { if (!(dialog ? dialog.contains(node) : false)) node.remove(); });
  }

  // needs no AI review: only your own statuses
  let improveHost = null, improveWords = '';
  function improveLine(dialog) {
    const data = PRR.block ? PRR.block.state().data : null;
    const improve = data ? data.comments.filter((r) => r.pending && r.mine && (data.data[r.node_id] || {}).status === 'improve').length : 0;
    const made = self.PRRUI.submitCheck.build({ improve });
    const words = made ? made.root.textContent : '';
    const had = dialog.querySelector('.prr-submit-check-host');
    if (had && had === improveHost && improveWords === words) return;
    if (had) had.remove();
    const box = made ? boxOf(dialog) : null;
    if (!box) return;
    improveHost = self.PRRUI.shadow('div', 'prr-submit-check-host', made.root).host;
    improveWords = words;
    S.helpAfter(dialog, box).insertAdjacentElement('afterend', improveHost);
  }

  async function check() {
    const ctx = A.pageContext();
    const dialog = ctx ? S.dialog().elements[0] : null;
    sweep(dialog);
    if (!dialog) { state('idle'); return; }
    if (!info.has(dialog)) info.set(dialog, { verified: null });
    const mine = info.get(dialog);
    improveLine(dialog);
    const reply = await reviewFor(ctx);
    if (!reply) { state('no-review'); return; }
    const own = await ownPull(ctx);
    const box = dialog.isConnected ? boxOf(dialog) : null;
    if (!box) { state('no-box'); return; }
    if (mine.verified === null) mine.verified = await survives(S.helpAfter(dialog, box));
    if (!mine.verified) { state('unverified', { reason: 'GitHub removed the throwaway element' }); return; }
    // the page moved on while this waited: the dialog closed, or is no longer the Submit review dialog, or its box was drawn again
    const still = [dialog.isConnected, box.isConnected, dialog.contains(box), S.dialog().elements[0] === dialog].every(Boolean);
    if (!still) { schedule(); return; }
    const summary = summaryOf(reply), suggested = own ? '' : suggestedOf(reply);
    // the review type is the reviewer's to pick: the choices are read to word the suggestion, never clicked
    const radios = Array.from(dialog.querySelectorAll('input[type="radio"]'));
    let wrap = dialog.querySelector('.' + HELP);
    // help built for a box GitHub has since replaced fills nothing: it is drawn again for the box that is there
    if ([!!wrap, wrap ? boxFor.get(wrap) !== box : false].every(Boolean)) { wrap.remove(); wrap = null; }
    if (!wrap) {
      const after = S.helpAfter(dialog, box);
      if (![after !== dialog, dialog.contains(after)].every(Boolean)) { state('no-box'); return; }
      wrap = build(dialog, box, summary, suggested, radios, own);
      after.insertAdjacentElement('afterend', wrap);
    }
    const detail = { summary: !!summary, suggested, radios: radios.map(radioKey) };
    const came = outcome.get(wrap);
    if (came) { state(came, detail); return; }
    const shown = !wrap.querySelector('button').hidden;
    state(shown ? 'offered' : (summary ? 'box-has-text' : 'no-summary'), detail);
  }

  async function pass() {
    if (running) { again = true; return; }
    running = true;
    try { await check(); } catch (e) { state('message', { error: String(e).slice(0, 120) }); } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }
  const schedule = () => PRR.loop.schedule();
  document.addEventListener('toggle', (e) => { if (S.togglesInPlace(e.target)) schedule(); }, true);
  API.check = pass;
  PRR.loop.register('submit', pass, { surfaces: ['submit help'], stamp: 'prrSubmit' });

  const CSS = `
.prr-submit-help { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 8px 0; font: 12px/20px -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; color: var(--fgColor-muted, #59636e); }
.prr-submit-help[hidden], .prr-submit-help [hidden] { display: none; }
.prr-submit-help .prr-submit-about { flex-basis: 100%; }
.prr-submit-help .prr-btn {
  appearance: none; box-sizing: border-box; height: 28px; padding: 0 8px; border: 1px solid var(--button-default-borderColor-rest, var(--borderColor-default, #d1d9e0)); border-radius: 6px; cursor: pointer;
  background: var(--button-default-bgColor-rest, #f6f8fa); color: var(--button-default-fgColor-rest, var(--fgColor-default, #1f2328)); font: inherit; font-weight: 500;
}
.prr-submit-help .prr-btn:hover { background: var(--button-default-bgColor-hover, #eff2f5); }
.prr-submit-help .prr-btn:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
`;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    document.adoptedStyleSheets = document.adoptedStyleSheets.concat(sheet);
  } catch (e) {
    const style = document.createElement('style');
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }
})(self.PRR);
