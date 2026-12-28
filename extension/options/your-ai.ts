// The "Your AI" row in Preferences. Chrome is asked for native messaging from the Connect click, and nowhere else.
// What a provider says reaches the page only through textContent.
'use strict';
interface YourAi { state: string; id: string; name: string; version: string; jobs: string[]; problem?: string; detail?: string }
interface YourAiReply { ai?: YourAi; detail?: string }
declare var PRR_AI_STATE: string | undefined;
// set only while a hello has succeeded: a failed one says nothing about what the AI offers
declare var PRR_AI_OFFERS: { name: string; jobs: string[] } | undefined;
(function () {
  const C = self.PRR_CONTRACT;
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  // only the jobs a button on GitHub sends to a connection: add one here when its button is wired
  const DOES: Record<string, string> = { improve: 'improve a comment', ask: 'answer a question', reply: 'draft a reply', check: 'check what was addressed', review: 'run an AI review' };

  const send = (type: string, more?: object) => new Promise<YourAiReply | null | undefined>((resolve) => {
    chrome.runtime.sendMessage(Object.assign({ v: C.version, type }, more), (reply: YourAiReply) => resolve(chrome.runtime.lastError ? null : reply));
  });
  const NAMES: Record<string, string> = { claude: 'Claude Code', codex: 'Codex' };
  const shownName = (id: string) => NAMES[id] || id;
  const PROVIDERS = 'https://github.com/codebycarlos/better-code-review/tree/main/providers';
  const COMMANDS = ['/plugin marketplace add codebycarlos/better-code-review', '/plugin install better-code-review@better-code-review', '/better-code-review:setup ' + chrome.runtime.id];

  // for a person's own AI tool, which writes the program that connects it
  const PROMPT = ['Write a provider for Better Code Review, a Chrome extension for code review on GitHub. A provider is a small program that connects an AI to it.',
    '',
    '1. Ask me which AI to use.',
    '2. Clone https://github.com/codebycarlos/better-code-review and read interface/INTERFACE.md. Follow all of it, including Safety. List only the jobs that work.',
    '3. Save the provider in a folder that will not move, outside the clone.',
    '4. Test it with: python3 interface/check_provider.py /full/path/to/provider',
    '   This makes real AI calls, so ask me first. Correct what it reports, and tell me what it could not check.',
    '5. Register it with Chrome as my_ai, or another name if that is taken. My extension id is ' + chrome.runtime.id + '.',
    '6. Tell me who receives my code, and the connection name to type in Preferences, under Your AI.'].join('\n');

  function words(ai: YourAi) {
    if (ai.state === 'ready') {
      const jobs = ai.jobs.map((job) => DOES[job]).filter(Boolean);
      return 'Connected to ' + ai.name + ', version ' + ai.version + '. ' + (jobs.length ? 'It can: ' + jobs.join(', ') + '.' : 'It offers nothing the buttons on GitHub use yet.') + (ai.problem ? ' ' + ai.problem : '');
    }
    if (ai.state === 'none') return '';
    if (ai.state === 'missing') return 'Not found. Nothing on this computer is registered for ' + shownName(ai.id) + '. Set it up first, then press Connect again.';
    if (ai.state === 'version') return 'Wrong version. ' + ai.detail;
    return ai.detail;
  }

  // the AIs with a radio button of their own; any other is typed as a connection name
  const KINDS = ['claude', 'codex', 'other'];
  const chosen = () => KINDS.find((one) => $('ai-kind-' + one).checked)!;
  const other = () => chosen() === 'other';
  function kind(id: string) {
    const shown = KINDS.includes(id) ? id : 'other';
    $('ai-kind-' + shown).checked = true;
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
    self.PRR_AI_OFFERS = ai.state === 'ready' ? { name: ai.name, jobs: ai.jobs } : undefined;
    document.dispatchEvent(new CustomEvent('prr:ai'));
  }

  // once connected the fields are out of the way until Change is pressed
  let connection: YourAi | null = null;
  function form(on: boolean) {
    $('ai-row').hidden = on;
    if (!on) $('ai-who').textContent = connection!.name + ' ' + connection!.version;
    $('ai-form').querySelector('fieldset')!.hidden = !on;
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
    $('value-ai').textContent = ai.state === 'ready' ? 'Connected to ' + ai.name
      : ({ none: 'Not connected', missing: 'Not found', version: 'Wrong version', permission: 'Not allowed' } as Record<string, string>)[ai.state] || 'Not answering';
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

  const SHARED = ['When you press an AI button, the program you choose gets what that button needs. This can include the pull request’s address, title, description, commit messages and ticket points; comments, replies and usernames; related code and the folder of your clone; and your questions, notes and style instructions.',
    'Only your own review command runs in your clone and can read the code there. The Claude Code and Codex sample reviewers do not: they read the title, description and changed code with gh.',
    'The program may send all this to an AI company, whose terms then apply.',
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
    if (!/^[A-Za-z0-9_]{1,40}$/.test(name)) { note('A connection name has only letters, digits and _.', true); $('ai-name').setAttribute('aria-invalid', 'true'); $('ai-name').focus(); return; }
    // Chrome asks only while a person's own click still counts, so the request starts inside that click
    const request = () => chrome.permissions.request({ permissions: ['nativeMessaging'] });
    let granted = false;
    try {
      if (agreed) granted = await request();
      else {
        let asked: Promise<boolean> | null = null;
        const yes = await self.PRRUI.confirm.ask({ title: 'Connect your AI?', lines: SHARED, confirmLabel: 'Agree and connect', opener: $('ai-connect'),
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

  $('ai-extension').textContent = chrome.runtime.id;
  function commandRow(command: string, label: string, said: string) {
    const code = Object.assign(document.createElement('code'), { textContent: command });
    const copy = Object.assign(document.createElement('button'), { type: 'button', className: 'prrui-btn', textContent: 'Copy command' });
    copy.setAttribute('aria-label', label);
    copy.addEventListener('click', async () => {
      let done = true;
      try { await navigator.clipboard.writeText(command); } catch (e) { done = false; }
      self.PRRUI.toast.show(done ? said : 'Could not copy. Select the text instead.', done ? 'success' : 'error');
    });
    const row = Object.assign(document.createElement('div'), { className: 'opt-step' });
    row.append(code, copy);
    return row;
  }
  COMMANDS.forEach((command, at) => {
    const item = document.createElement('li');
    item.append(commandRow(command, 'Copy command ' + (at + 1), 'Command ' + (at + 1) + ' copied.'));
    $('ai-commands').append(item);
  });
  $('ai-codex-command').append(commandRow('git clone https://github.com/codebycarlos/better-code-review.git && python3 better-code-review/providers/codex/setup.py ' + chrome.runtime.id, 'Copy command for Codex', 'Command copied.'));
  const copyPrompt = self.PRRUI.kit.button('Copy prompt', { id: 'ai-prompt', class: 'prrui-btn', 'aria-describedby': 'ai-prompt-help' });
  $('ai-prompt-row').append(copyPrompt);
  copyPrompt.addEventListener('click', async () => {
    let done = true;
    try { await navigator.clipboard.writeText(PROMPT); } catch (e) { done = false; }
    self.PRRUI.toast.show(done ? 'Prompt copied.' : 'Could not copy. Try again.', done ? 'success' : 'error');
  });
  KINDS.forEach((one) => $('ai-kind-' + one).addEventListener('change', () => kind(one)));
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
    if (reply && reply.ai) self.PRRUI.toast.show('Disconnected.');
    (other() ? $('ai-name') : $('ai-connect')).focus();
  });
  $('ai-change').addEventListener('click', () => {
    form(true);
    $('ai-kind-' + chosen()).focus();
  });
  const agreedToRead = () => self.PRR_SWITCH.agreed().then(gate);
  self.PRR_SWITCH.watch(agreedToRead);
  send('ai.hello', { fresh: true }).then(show).then(agreedToRead);
})();
