// The "Your AI adapter" row in Preferences. Chrome is asked for native messaging from the Connect click, and nowhere else.
// What an adapter says reaches the page only through textContent.
'use strict';
interface YourAi { state: string; id: string; name: string; version: string; jobs: string[]; problem?: string; detail?: string }
interface YourAiReply { ai?: YourAi; detail?: string }
declare var PRR_AI_STATE: string | undefined;
// set only while a hello has succeeded: a failed one says nothing about what the AI offers
(function () {
  const C = self.PRR_CONTRACT;
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  const send = (type: string, more?: object) => new Promise<YourAiReply | null | undefined>((resolve) => {
    chrome.runtime.sendMessage(Object.assign({ v: C.version, type }, more), (reply: YourAiReply) => resolve(chrome.runtime.lastError ? null : reply));
  });
  const NAMES: Record<string, string> = { claude: 'Claude Code' };
  const shownName = (id: string) => NAMES[id] || id;
  const PROVIDERS = 'https://github.com/codebycarlos/better-code-review/tree/main/helper/adapters';

  function words(ai: YourAi) {
    if (ai.state === 'ready') return ai.problem || '';
    if (ai.state === 'none') return '';
    if (ai.state === 'missing') return 'Not found. The helper has no adapter for ' + shownName(ai.id) + '. Install the helper first, then press Connect again.';
    if (ai.state === 'version') return 'Wrong version. ' + ai.detail;
    return ai.detail;
  }

  // the AIs listed by name; any other is typed as an adapter name
  const KINDS = ['claude', 'other'];
  const chosen = () => $<HTMLSelectElement>('ai-kind').value;
  const other = () => chosen() === 'other';
  function kind(id: string) {
    const shown = KINDS.includes(id) ? id : 'other';
    $<HTMLSelectElement>('ai-kind').value = shown;
    KINDS.forEach((one) => { $('ai-' + one).hidden = one !== shown; });
  }

  // a failure is drawn as a danger message; anything else as plain text
  function note(text: string | undefined, bad?: boolean) {
    const node = $('ai-status');
    node.textContent = text!;
    node.className = bad ? 'prrui-notice' : '';
    if (bad) node.dataset.tone = 'danger'; else delete node.dataset.tone;
  }

  function status(ai: YourAi) {
    note(words(ai), ai.state !== 'ready' && ai.state !== 'none');
    if (ai.state !== 'missing') return;
    const link = Object.assign(document.createElement('a'), { textContent: 'Set-up guide', href: PROVIDERS + (NAMES[ai.id] ? '/' + ai.id : ''), target: '_blank', rel: 'noopener' });
    $('ai-status').append(' ', link);
  }

  // what options.js needs to know about the connection
  function tell(ai: YourAi) {
    self.PRR_AI_STATE = ai.state;
    document.dispatchEvent(new CustomEvent('prr:ai'));
  }

  // once connected the fields are out of the way until Change is pressed
  let connection: YourAi | null = null;
  function form(on: boolean) {
    $('ai-row').hidden = on;
    if (!on) {
      $('ai-who').textContent = connection!.name + ' ' + connection!.version;
    }
    $('ai-change').hidden = on;
    $('ai-pick').hidden = !on;
    $('ai-connect').hidden = !on;
    if (on) kind(chosen()); else KINDS.forEach((one) => { $('ai-' + one).hidden = true; });
  }

  // nothing is connected before the person has agreed to what the extension reads
  let on = true;
  function gate(said: boolean) {
    on = said;
    if (!busy && !said) $('ai-connect').setAttribute('aria-disabled', 'true'); else if (!busy) $('ai-connect').removeAttribute('aria-disabled');
    const reason = 'To connect, first press Read and turn on at the top of this page.';
    if (!said) note(reason);
    else if ($('ai-status').textContent === reason) note('');
  }

  function show(reply: YourAiReply | null | undefined) {
    const ai = reply && reply.ai;
    if (!ai) {
      $('value-ai').textContent = 'Not known';
      note((reply && reply.detail) || 'The extension did not answer. Try again.', true);
      return;
    }
    const agent = ai.state === 'ready' ? ai.name : '';
    document.body.dataset.agent = agent;
    $('prompts-note').textContent = $('prompts-note').textContent!.replace(/^Copy prompt and .+? use the same/, () => 'Copy prompt and ' + (agent || 'your agent') + ' use the same');
    const review = document.getElementById('h-prompt-review');
    if (review) review.textContent = agent ? 'Agent review (' + agent + ')' : 'Agent review';
    $('value-ai').textContent = agent || ({ none: 'No agent connected', missing: 'Not found', version: 'Wrong version', permission: 'Not allowed' } as Record<string, string>)[ai.state] || 'Not answering';
    status(ai);
    $('ai-disconnect').hidden = ai.state === 'none';
    connection = ai;
    form(ai.state !== 'ready');
    if (ai.id && !$('ai-name').value) {
      kind(ai.id);
      if (!NAMES[ai.id]) $('ai-name').value = ai.id;
    }
    tell(ai);
  }

  const SHARED = ['When you press an agent button, the program you choose gets what that button needs. This can include the pull request’s address, title, description, commit messages and ticket points; comments, replies and usernames; related code; and your annotations and prompts.',
    'An agent review starts your agent with your own settings, and those decide what it can read. The Claude Code adapter gives it your review request and the pull request’s address. For the other buttons, it sends the comments and your prompt, and Claude reads what else it needs, as your settings allow.',
    'Address changes code in your copy of the repository, then commits and pushes it. As soon as the agent answers, Reword saves the new text to your pending comment on GitHub, and Draft reply saves a pending reply there.',
    'The program may send all this to an AI company, whose terms then apply.',
    'Agent features use your own AI account and may cost extra.',
    'If you set up the helper, opening a pull request fetches its comments with your gh sign-in.',
    'Other people wrote some of this text. Check that you are allowed to share it. You can disconnect at any time.'];
  // read before the click: reading storage during it could lose the click Chrome needs
  let agreed = false;
  self.PRR_SWITCH.aiAgreed().then((said: boolean) => { agreed = said; });

  let busy = false;
  // aria-disabled keeps the focus on the button, which a disabled one would drop
  function working(on: boolean) {
    busy = on;
    $('ai-connect').textContent = on ? 'Connecting\u2026' : 'Connect';
    if (on) $('ai-connect').setAttribute('aria-disabled', 'true'); else $('ai-connect').removeAttribute('aria-disabled');
  }

  async function connect(event: Event) {
    event.preventDefault();
    if (busy || !on) return;
    const name = other() ? $('ai-name').value.trim() : chosen();
    $('ai-name').removeAttribute('aria-invalid');
    if (!/^[A-Za-z0-9_]{1,40}$/.test(name)) { note('An adapter name has only letters, digits and _.', true); $('ai-name').setAttribute('aria-invalid', 'true'); $('ai-name').focus(); return; }
    // Chrome asks only while a person's own click still counts, so the request starts inside that click
    const request = () => chrome.permissions.request({ permissions: ['nativeMessaging'] });
    let granted = false;
    try {
      if (agreed) granted = await request();
      else {
        let asked: Promise<boolean> | null = null;
        const yes = await self.PRRUI.confirm.ask({ title: 'Connect your agent adapter?', lines: SHARED, confirmLabel: 'Agree and connect', opener: $('ai-connect'),
          run: () => { asked = request(); return Promise.all([asked, self.PRR_SWITCH.agreeAi()]); } });
        if (!yes) return;
        agreed = true;
        granted = await asked!;
      }
    } catch (e) { /* refused */ }
    if (!granted) { note('Chrome did not allow it, so nothing was connected.', true); return; }
    note('Connecting.');
    working(true);
    try { await finish(name); } finally { working(false); }
  }

  async function finish(name: string) {
    document.dispatchEvent(new CustomEvent('prr:allowed'));
    const reply = await send('ai.connect', { id: name });
    if (!(reply && reply.ai && reply.ai.state === 'missing')) { show(reply); return; }
    // nothing was saved: the row shows what was connected before, and the message says what happened
    show(await send('ai.hello', { fresh: true }));
    status(reply.ai);
  }

  const copyPrompt = self.PRRUI.kit.button('Copy prompt', { id: 'ai-prompt', class: 'prrui-btn', 'aria-describedby': 'ai-prompt-help' });
  $('ai-prompt-row').append(copyPrompt);
  copyPrompt.addEventListener('click', async () => {
    let done = true;
    try { await navigator.clipboard.writeText(self.PRR_PROMPTS.text('adapter', {}, (await self.PRR_SETTINGS.read()).prompts)); } catch (e) { done = false; }
    if (done) self.PRRUI.banner.done(copyPrompt, 'Copied', $('ai-other'));
    else self.PRRUI.banner.show('Could not copy. Try again.', 'error', $('ai-other'));
  });
  $('ai-kind').addEventListener('change', () => kind(chosen()));
  // the AI chosen while installing the helper, unless one is connected already
  document.addEventListener('prr:pick-ai', (event) => {
    if (connection && connection.state === 'ready') return;
    kind((event as CustomEvent<string>).detail);
  });
  $('ai-form').addEventListener('submit', connect);
  $('ai-disconnect').addEventListener('click', async () => {
    $('ai-name').value = '';
    const reply = await send('ai.disconnect');
    show(reply);
    if (reply && reply.ai) self.PRRUI.banner.show('Disconnected.', 'success', $('panel-ai'));
    (other() ? $('ai-name') : $('ai-connect')).focus();
  });
  $('ai-change').addEventListener('click', () => {
    form(true);
    $('ai-kind').focus();
  });
  const agreedToRead = () => self.PRR_SWITCH.agreed().then(gate);
  self.PRR_SWITCH.watch(agreedToRead);
  send('ai.hello', { fresh: true }).then(show).then(agreedToRead);
})();
