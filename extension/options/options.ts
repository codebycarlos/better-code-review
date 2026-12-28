// The preferences page (Chrome's options page for the extension): the extension's own settings, kept in chrome.storage.local,
// what the last reviews said about conventions, and the helper's state.
// Text from the helper or a review reaches the page only through textContent.
'use strict';
type OptSettings = Awaited<ReturnType<typeof PRR_SETTINGS.read>>
type OptFeature = 'improve' | 'ask' | 'draft_reply' | 'check_ai' | 'hide_copilot' | 'codespace_menu'
interface OptHello {
  v?: number; ok?: boolean; state?: string; detail?: string; host_version?: string; helper?: number; commands?: string; signed_in?: boolean; running?: number
  tools?: { gh?: boolean; python3?: boolean }
  ais?: string[]
  repos?: OptRepo[]
}
interface OptRepo { repo?: string; state?: string; count?: number; created_at?: string }
interface OptLine { cmd?: string; link?: string; download?: string; href?: string; text?: string }
(function () {
  const C = self.PRR_CONTRACT;
  const SETTINGS = self.PRR_SETTINGS;
  const EDITOR = self.PRR_EDITOR;
  const BACKUP = self.PRR_BACKUP;
  const PROMPT_LIST = self.PRR_PROMPT_LIST;
  const el = PRR.el;
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  const TROUBLE = 'https://github.com/codebycarlos/better-code-review/blob/main/docs/guides/troubleshooting.md';
  const SOUNDS_LIMIT = 3000;
  const AI_FEATURES = ['improve', 'ask', 'draft_reply', 'check_ai'] as const;
  const SWITCHES: OptFeature[] = [...AI_FEATURES, 'hide_copilot', 'codespace_menu'];
  const FEATURES = {
    improve: ['improve', 'Improve with AI'], ask: ['ask', 'Ask AI'],
    draft_reply: ['reply', 'Draft reply with AI'], check_ai: ['check', 'Check changes with AI']
  } as const;
  const offered = (id: typeof AI_FEATURES[number]) => !self.PRR_AI_OFFERS || self.PRR_AI_OFFERS.jobs.includes(FEATURES[id][0]);
  const REPO = 'https://github.com/codebycarlos/better-code-review';
  const HELPER_GUIDE = REPO + '/blob/main/docs/guides/getting-started.md#install-the-helper';
  // the AIs the helper can run, with what each needs
  const AIS = {
    claude: { name: 'Claude Code', needs: 'You also need Claude Code, signed in.' },
    codex: { name: 'Codex', needs: 'You also need the Codex command line, signed in. Nobody has tried it with real Codex yet, and it may be able to read other files on your computer.' },
    other: { name: 'Another AI', needs: 'After you install the helper, choose Other under Your AI and press Copy prompt. Your AI coding tool then writes the adapter.' },
    none: { name: 'No AI', needs: '' }
  };
  type HelperAi = keyof typeof AIS;
  const WINDOWS = 'The helper doesn\u2019t work on Windows yet. Everything else does.';
  const OTHER_COPY = 'The helper is set up for a different copy of this extension.';
  const AGAIN_MS = 3000;
  let platform = '';
  let waiting = '';      // what the helper last answered while the steps to install or update it are shown
  let looking = false;
  let chosenAi: HelperAi = 'none';
  let release: 'yes' | 'no' | 'unknown' = 'unknown';   // whether this version has a download
  let saved: OptSettings = null!;      // the settings as storage holds them
  let wiping = false;    // all data was just deleted: leave without asking about unsaved words

  // Asks the helper one thing. Every failure becomes {ok:false, state, detail}.
  function callHost(op: string, fields?: object): Promise<OptHello> {
    // not allowed yet is the same as not installed
    if (!chrome.runtime.sendNativeMessage) return Promise.resolve({ ok: false, state: 'host-missing', detail: '' });
    return new Promise<OptHello>((resolve) => {
      const fail = (state: string, detail: unknown, helper?: number) => resolve({ ok: false, state, detail: String(detail || '').slice(0, 300), helper });
      try {
        C.ask(Object.assign({ op }, fields || {}, { caller: 'extension' }), (reply: OptHello) => {
          const err = chrome.runtime.lastError;
          if (err) return fail(/not found|forbidden/i.test(err.message!) ? 'host-missing' : 'host-error', err.message);
          if (!reply || typeof reply !== 'object') return fail('host-error', 'The helper sent no reply.');
          if (!C.speaks(reply.v)) return fail('protocol', 'The helper speaks contract ' + reply.v + ', this extension speaks ' + C.version + '.', reply.v);
          if (reply.state === 'bad-op') return fail('protocol', 'The helper does not know ' + op + '.', reply.v);
          resolve(reply);
        });
      } catch (e) { fail('host-error', e); }
    });
  }

  function say(id: string, text?: string | null, tone?: string) {
    const node = $(id);
    node.textContent = text || '';
    if (tone) node.dataset.tone = tone; else delete node.dataset.tone;
  }

  // ---- a heading asked for by the address or a link takes the focus
  function show(id: string) {
    const heading = $(id);
    for (let fold = heading.closest('details'); fold; fold = fold.parentElement!.closest('details')) fold.open = true;
    heading.scrollIntoView();
    heading.focus({ preventScroll: true });
  }

  // whether the connected AI can run, as your-ai.js says
  let connected = false;

  // a feature the connected AI does not offer can't be switched, and keeps what was saved
  function features() {
    const can = AI_FEATURES.filter(offered);
    const some = can.length < AI_FEATURES.length;
    AI_FEATURES.forEach((id) => {
      $(id).disabled = !offered(id);
      const why = id + '-why';
      if (offered(id)) $(id).removeAttribute('aria-describedby'); else $(id).setAttribute('aria-describedby', why);
      $(why).textContent = offered(id) ? '' : self.PRR_AI_OFFERS!.name + ' doesn\u2019t offer this.';
      $(why).hidden = offered(id);
    });
    $('all_ai').disabled = !can.length;
    $('all_ai').checked = can.length > 0 && can.every((id) => saved[id]);
    const on = can.filter((id) => saved[id]).map((id) => FEATURES[id][1]);
    $('features-form').hidden = !connected;
    $('features-later').hidden = connected;
    say('value-features', !connected ? 'Needs an AI'
      : !can.length ? self.PRR_AI_OFFERS!.name + ' offers none of them'
        : !some && on.length === can.length ? 'All on' : on.length ? 'On: ' + on.join(', ') : 'All off');
  }

  function values() {
    say('value-editor', EDITOR.EDITORS[saved.editor as PrrEditorKey] ? 'Open in ' + EDITOR.nameOf(saved.editor) : 'Not set. You are asked on first use');
    const count = Object.keys(saved.folders).length;
    say('value-folder', count === 1 ? '1 folder set' : count ? count + ' folders set' : 'None set. Open in editor asks for one');
    say('value-sounds', saved.sounds_like || 'For Improve with AI and Draft reply');
    say('value-github', saved.hide_copilot && saved.codespace_menu ? 'Copilot hidden. Codespace in Review tools' : saved.hide_copilot ? 'Copilot hidden' : saved.codespace_menu ? 'Codespace in Review tools' : 'As GitHub shows them');
    features();
  }

  // what has just been done. A problem that stays is written where it is instead
  const toast = (words: string, tone?: PrrToastTone) => self.PRRUI.toast.show(words, tone);
  async function copyText(text: string) {
    try { await navigator.clipboard.writeText(text); toast('Copied.'); }
    catch (e) { toast('Could not copy. Select the text instead.', 'error'); }
  }

  // the helper's state beside its heading: a colour, a mark and always the word
  const STATES = {
    checking: ['Checking', '', ''], connected: ['Connected', 'success', 'check'], attention: ['Needs attention', 'attention', 'alert'],
    absent: ['Not installed', '', ''], unasked: ['Not added', '', ''], version: ['Needs an update', 'attention', 'alert'], failed: ['Not answering', 'danger', 'x'],
    update: ['Needs an update', 'attention', 'alert'], other: ['Set up for another copy', 'attention', 'alert'], windows: ['Not available on Windows', '', '']
  };
  function label(state: keyof typeof STATES, version = '') {
    const [word, tone, mark] = STATES[state];
    const node = $('helper-label');
    node.dataset.tone = tone;
    // read out with what it is about, since the heading is not read with it
    node.replaceChildren(mark ? self.PRRUI.kit.icon(mark) : el('span', 'prrui-state-dot'), el('span', 'prrui-sr', 'Helper: '), el('span', 'opt-state-word', word));
    node.querySelector('.prrui-state-dot')?.setAttribute('aria-hidden', 'true');
    say('value-helper', version);
  }

  // ---- helper state and what to do when something is missing (each command is exact)
  function help(parent: HTMLElement, lines: OptLine[]) {
    lines.forEach((line) => {
      if (line.cmd) {
        const row = el('div', 'opt-step'), copy = el('button', 'prrui-btn', 'Copy command');
        copy.type = 'button';
        copy.setAttribute('aria-label', 'Copy command ' + line.cmd);
        copy.addEventListener('click', () => copyText(line.cmd!));
        row.append(el('code', 'opt-cmd', line.cmd), copy);
        parent.appendChild(row);
      }
      else if (line.download) {
        const a = el('a', 'prrui-btn opt-download', line.download);
        a.href = line.href!;
        a.dataset.kind = 'primary';
        parent.appendChild(a);
      }
      else if (line.link) {
        const p = el('p'), a = el('a', '', line.link);
        a.href = line.href!;
        if (line.href!.startsWith('#')) a.addEventListener('click', (event) => { event.preventDefault(); show(line.href!.slice(1)); });
        else { a.target = '_blank'; a.rel = 'noopener'; }
        p.appendChild(a);
        parent.appendChild(p);
      } else parent.appendChild(el('p', '', line.text));
    });
  }

  function guidance(hello: OptHello) {
    const lines: OptLine[] = [];
    if (!hello.ok) {
      if (hello.state === 'protocol') {
        lines.push({ text: newer(hello) ? C.protocolWords(hello) : 'This needs a newer helper.' });
      } else {
        lines.push({ text: 'The helper did not answer. Press Check again.' });
        lines.push({ link: 'What to check', href: TROUBLE });
        if (hello.detail || hello.state) lines.push({ text: 'Details: ' + (hello.detail || hello.state) });
      }
      return lines;
    }
    const tools = hello.tools || {};
    if (tools.python3 === false) lines.push({ text: 'python3 was not found on the helper\'s PATH:' }, { cmd: 'brew install python' });
    return lines;
  }

  // the checklist after install: each item has a mark and words, and says what to do when it is not done
  type Github = 'ok' | 'signed-out' | 'no-gh';
  let status: { github: Github; ais?: string[] } | null = null;
  function item(done: boolean, name: string, lines: OptLine[] = []) {
    const row = el('li'), head = el('p', 'opt-check-head');
    row.dataset.done = String(done);
    head.append(self.PRRUI.kit.icon(done ? 'check' : 'alert'), el('span', 'prrui-sr', done ? 'Done: ' : 'To do: '), el('span', '', name));
    row.appendChild(head);
    help(row, lines);
    return row;
  }
  // nothing to fix, so no alert mark
  function optional(name: string) {
    const row = el('li'), head = el('p', 'opt-check-head');
    head.append(el('span', 'prrui-sr', 'Optional: '), el('span', '', name));
    row.appendChild(head);
    help(row, [{ link: 'Go to Your AI', href: '#h-ai' }]);
    return row;
  }
  function checklist() {
    const list = $('helper-checks');
    list.hidden = !status;
    if (!status) { list.replaceChildren(); return; }
    const { github, ais } = status;
    const rows = [item(true, 'Connected to Chrome')];
    if (github === 'ok') rows.push(item(true, 'GitHub signed in'));
    else if (github === 'signed-out') rows.push(item(false, 'GitHub not signed in', [{ text: 'Run this in a terminal, then press Check again.' }, { cmd: 'gh auth login' }]));
    else rows.push(item(false, 'GitHub command line tool (gh) not installed', [{ text: 'Reviews and comments need it. Install it, sign in, then press Check again.' }, { cmd: 'brew install gh' }, { cmd: 'gh auth login' },
      { link: 'Without Homebrew, get it from cli.github.com', href: 'https://cli.github.com' }]));
    const names = (ais || []).map((id) => (id === 'claude' || id === 'codex' ? AIS[id].name : id)).join(', ');
    if (self.PRR_AI_OFFERS) rows.push(item(true, 'AI connected: ' + self.PRR_AI_OFFERS.name));
    else if (names) rows.push(optional('AI: none connected (optional). Found: ' + names));
    // an older helper does not say which AIs it found
    else if (ais) rows.push(optional('AI: none connected (optional)'));
    list.replaceChildren(...rows);
  }

  // Said once: the helper keeps a copy on disk. Nothing new is agreed to, so it only has to be dismissed.
  const SHARED_SEEN = 'prr.shared-note';
  async function sharedNote(hello: OptHello) {
    $('shared-note').hidden = !hello.ok || !!(await chrome.storage.local.get(SHARED_SEEN))[SHARED_SEEN];
  }

  // only a file that is there and wrong is worth a banner: one never written is a choice
  let lastHello: OptHello | null = null;   // drawn again when the connection to an AI is known
  function setup(hello: OptHello) {
    lastHello = hello;
    sharedNote(hello);
    const review = hello.ok ? hello.commands : 'ok';
    $('setup').hidden = review === 'ok';
    say('setup-why', review === 'ok' ? '' : review === 'broken' ? 'The commands file cannot be read, so no AI review can be started.' : connected ? 'AI reviews use the connected AI. To use your own reviewer instead, add its command.' : 'No AI reviewer is set up, so no AI review can be started.');
    $('advanced').hidden = $('setup').hidden;
    say('setup-broken', review === 'broken' ? 'The commands file cannot be read. See Advanced at the bottom of this page.' : '');
    $('setup-broken').hidden = review !== 'broken';
    if (review === 'broken') {
      const link = Object.assign(document.createElement('a'), { textContent: 'Open Advanced', href: '#advanced' });
      link.addEventListener('click', (event) => { event.preventDefault(); $<HTMLDetailsElement>('more').open = true; $('more').querySelector('summary')!.focus(); });
      $('setup-broken').append(' ', link);
    }
  }

  // The helper's own AI command has its buttons shown once the person agrees to what an AI is sent, and hidden again here.
  async function offerHelperAi(usable: boolean) {
    const agreed = await self.PRR_SWITCH.helperAiAgreed();
    say('helper-ai', (agreed ? 'Hide' : 'Show') + ' the helper’s AI buttons on GitHub');
    $('helper-ai').hidden = !usable;
  }

  // checked: the person asked, so say the result even when nothing changed
  async function helper(checked?: boolean) {
    await lookForHelper();
    if (!checked) return;
    const status = $('helper-status');
    if (status.hidden) toast('Checked again.');
    else say('helper-status', 'Checked. ' + status.textContent);
  }

  const download = () => REPO + '/releases/download/v' + chrome.runtime.getManifest().version + '/better-code-review-helper.sh';

  // GitHub sends a file that is there somewhere else, and answers 404 for one that is not. Nothing is asked before the person has agreed.
  async function findRelease() {
    if (release !== 'unknown' || !(await self.PRR_SWITCH.agreed())) return;
    try {
      const reply = await fetch(download(), { method: 'HEAD', redirect: 'manual', credentials: 'omit', cache: 'no-store' });
      release = reply.ok || reply.type === 'opaqueredirect' ? 'yes' : reply.status === 404 ? 'no' : 'unknown';
    } catch (e) { /* offline: the steps then name both ways */ }
  }

  // the steps to install or update the helper: from this version's release, or from the code while there is none
  function steps(update: boolean): OptLine[] {
    if (platform === 'win') return [{ text: WINDOWS }];
    const id = chrome.runtime.id;
    const watching = { text: 'This page notices when it is done.' };
    if (release === 'no') {
      return [{ text: update ? 'The update is not ready yet. Try again later. Installed from the code? Run:' : 'There is no download for this version yet. Until there is, this command gets the code with Git and installs the helper. Run it in a terminal:' },
        { cmd: update ? 'git pull && ./install' : 'git clone ' + REPO + '.git && cd better-code-review && ./install --extension-id ' + id },
        watching];
    }
    const other = id === (C.storeId || C.keyId) ? '' : ' --extension-id ' + id;
    const lines: OptLine[] = [{ download: 'Download the helper', href: download() },
      { text: 'Chrome cannot install it for you, so run this in a terminal:' },
      { cmd: 'sh ~/Downloads/better-code-review-helper.sh' + other },
      { text: 'If your browser added a number to the file\u2019s name, delete the older downloads and download it again.' },
      watching];
    if (update) lines.unshift({ text: 'To update the helper, download it again and run it.' });
    if (release === 'unknown') lines.push({ link: 'If there is no download yet, install it from the code', href: HELPER_GUIDE });
    return lines;
  }

  // which AI to connect, then the steps for it
  function installer(parent: HTMLElement) {
    const set = el('fieldset', 'opt-set'), after = el('div', 'opt-help-steps');
    const draw = () => {
      after.replaceChildren();
      const { needs } = AIS[chosenAi];
      help(after, [{ text: 'You need macOS or Linux, Python 3 and the GitHub command line tool (gh), signed in.' + (needs ? ' ' + needs : '') }, ...steps(false)]);
    };
    set.appendChild(el('legend', 'opt-label', 'Do you also want to connect an AI? (optional)'));
    (Object.keys(AIS) as HelperAi[]).forEach((id) => {
      const label = el('label', 'opt-check'), input = el('input');
      Object.assign(input, { type: 'radio', name: 'helper-ai-kind', id: 'helper-ai-' + id, checked: id === chosenAi });
      input.addEventListener('change', () => { chosenAi = id; draw(); });
      label.append(input, ' ' + AIS[id].name);
      set.appendChild(label);
    });
    draw();
    parent.append(set, after);
  }

  // a newer helper is never offered the download, which would take it back
  const newer = (hello: OptHello) => hello.state === 'protocol' && Number(hello.helper) > C.version;
  const answered = (hello: OptHello) => [hello.ok, hello.state, hello.detail, hello.host_version].join('|');

  // while the steps are shown and the page is in view, see whether they have been followed
  async function again() {
    if (!waiting || looking || document.visibilityState !== 'visible') return;
    looking = true;
    try {
      if (answered(await callHost('hello', {})) !== waiting) { await lookForHelper(true); await conventions(); }
    } finally { looking = false; }
  }

  // the box under the status, keeping the keyboard's place when what it held goes
  function fillHelp(lines: OptLine[], choose = false) {
    const box = $('helper-help');
    const held = box.contains(document.activeElement);
    box.replaceChildren();
    help(box, lines);
    if (choose) installer(box);
    box.hidden = !box.firstChild;
    if (held) $('h-helper').focus({ preventScroll: true });
  }

  let opened = false;
  function helperThere(is: boolean) {
    if (is && !opened) { $<HTMLDetailsElement>('extra').open = true; opened = true; }
    $('more').hidden = !is;
    $('folder-prompt-block').hidden = !is;
    $('file-row').hidden = !is;
    $('ai-needs-helper').hidden = Boolean(chrome.runtime.sendNativeMessage);
    $('ai-form').hidden = !chrome.runtime.sendNativeMessage;
  }

  // quiet: the page is looking again by itself, so nothing is said until the answer is in
  async function lookForHelper(quiet?: boolean) {
    // not allowed yet: nothing to ask, and nothing to nag about
    $('helper-allow').hidden = Boolean(chrome.runtime.sendNativeMessage) || platform === 'win';
    if (!chrome.runtime.sendNativeMessage) {
      label(platform === 'win' ? 'windows' : 'unasked');
      $('helper-status').hidden = false;
      say('helper-status', platform === 'win' ? WINDOWS : 'To add it, press Allow the helper. Chrome asks you to confirm, then the install steps show here.');
      $('recheck').hidden = true;
      status = null;
      checklist();
      helperThere(false);
      return;
    }
    $('recheck').hidden = false;
    const was = waiting;
    if (!quiet) {
      say('helper-status', '');
      $('helper-status').hidden = true;
      label('checking');
    }
    const hello = await callHost('hello', {});
    helperThere(hello.state !== 'host-missing');
    if (hello.state === 'host-missing') {
      const other = /forbidden/i.test(hello.detail || '');
      // no helper is a normal way to use the extension
      label(platform === 'win' ? 'windows' : other ? 'other' : 'absent');
      say('helper-status', other ? OTHER_COPY : '');
      $('helper-status').hidden = !other;
      await findRelease();
      if (platform === 'win') fillHelp(steps(false)); else fillHelp([], true);
      waiting = platform === 'win' ? '' : answered(hello);
      $('advanced').hidden = true;
      $('setup-broken').hidden = true;
      $('helper-ai').hidden = true;
      $('helper-warn').hidden = !other;
      status = null;
      checklist();
      return;
    }
    const update = hello.state === 'protocol' && !newer(hello);
    waiting = update && platform !== 'win' ? answered(hello) : '';
    const lines = guidance(hello);
    let github: Github = hello.tools && hello.tools.gh === false ? 'no-gh' : 'ok';
    if (hello.ok && github === 'ok' && (await callHost('github_signed_in', {})).signed_in === false) github = 'signed-out';
    status = hello.ok ? { github, ais: hello.ais } : null;
    checklist();
    if (update) { await findRelease(); lines.push(...steps(true)); }
    // the first line is the status, so the box below does not say it again
    const connected = hello.ok && !update && was ? 'The helper is connected.' : '';
    say('helper-status', hello.ok ? connected : lines.shift()!.text);
    $('helper-status').hidden = hello.ok! && !connected;
    fillHelp(lines);
    if (connected && chosenAi !== 'none' && self.PRR_AI_STATE !== 'ready') {
      document.dispatchEvent(new CustomEvent('prr:pick-ai', { detail: chosenAi }));
      const next = el('a', '', chosenAi === 'other' ? 'Next, connect your AI' : 'Next, connect ' + AIS[chosenAi].name);
      next.href = '#h-ai';
      next.addEventListener('click', (event) => { event.preventDefault(); show('h-ai'); });
      $('helper-status').append(' ', next);
    }
    const box = $('helper-help');
    const fine = box.hidden && github === 'ok';
    label(!hello.ok ? (hello.state === 'protocol' ? 'version' : 'failed') : update ? 'update' : fine ? 'connected' : 'attention', hello.ok ? 'Version ' + String(hello.host_version || 'unknown') : '');
    $('helper-warn').hidden = hello.ok! && fine;
    setup(hello);
    await offerHelperAi(hello.ok! && hello.commands === 'ok');
  }

  const HELPER_AI = ['When you press an AI button, the program in your commands file gets what that button needs. This can include the pull request’s address, commit messages, comments, replies, usernames, related code, and your questions, notes, review prompt and style instructions.',
    'Only your own review command runs in your clone and can read the code there. The built-in Claude Code and Codex reviewers do not: they read the title, description and changed code with gh.',
    'The program may send all this to an AI company, whose terms then apply.',
    'With the helper, opening a pull request fetches its comments with your gh sign-in.',
    'Other people wrote some of this text. Check that you are allowed to share it.'];

  async function allowHelper() {
    // Chrome asks only while a person's own click still counts
    let granted = false;
    try { granted = await chrome.permissions.request({ permissions: ['nativeMessaging'] }); } catch (e) { /* refused */ }
    if (!granted) { say('helper-status', 'Chrome did not allow it.'); return; }
    await afterAllowed();
  }

  async function afterAllowed() {
    // Chrome may give an open page the new permission only once it is loaded again
    if (!chrome.runtime.sendNativeMessage) { say('helper-status', 'Allowed. Reload this page to see the helper.'); $('helper-status').hidden = false; return; }
    await helper(true);
    if ($('helper-allow').hidden) $($('helper-status').hidden ? 'h-helper' : 'helper-status').focus();
    await conventions();
  }

  // ---- conventions: one status line, from what the newest review said
  function ago(iso: string) {
    const days = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86400000));
    if (!Number.isFinite(days)) return '';
    return days === 0 ? 'today' : days === 1 ? '1 day ago' : days + ' days ago';
  }

  function conventionLine(row: OptRepo) {
    if (row.state === 'none') return 'None set up. AI reviews still work';
    if (row.state === 'not_loaded') return 'Set up, but the last review could not read them';
    const count = Number.isInteger(row.count) ? row.count + (row.count === 1 ? ' convention checked' : ' conventions checked') : 'Conventions checked';
    return count + ', ' + ago(row.created_at!);
  }

  async function conventions() {
    const reply = await callHost('conventions', {});
    if (!reply.ok) { say('value-conventions', 'Not known without the helper'); return; }
    const rows = Array.isArray(reply.repos) ? reply.repos : [];
    say('value-conventions', !rows.length ? 'No AI review yet' : (rows.length > 1 ? rows[0].repo + ': ' : '') + conventionLine(rows[0]));
  }

  function countSounds() {
    const length = $('sounds_like').value.length;
    say('sounds-count', length.toLocaleString('en-GB') + ' of ' + SOUNDS_LIMIT.toLocaleString('en-GB'));
  }

  const unsaved = () => Boolean(saved) && (PROMPT_LIST.unsaved() || $('editor').value !== chosen(saved.editor) || $('link').value.trim() !== saved.link || foldersTyped() || $('sounds_like').value.trim() !== saved.sounds_like);

  async function running() {
    const reply = await callHost('conventions', {});
    return Boolean(reply.ok && reply.running! > 0);
  }

  const chosen = (editor: string) => (EDITOR.EDITORS[editor as PrrEditorKey] ? editor : '');
  const folderInputs = () => Array.from($('folders').querySelectorAll('input'));
  const foldersTyped = () => folderInputs().some((input) => input.value.trim() !== saved.folders[input.dataset.repo!]) || Boolean($('new-repo').value.trim() || $('new-folder').value.trim());
  const linkRow = () => { $('link-row').hidden = $('editor-save').hidden = $('editor').value !== 'custom'; };

  function drawFolders() {
    $('folders-note').hidden = !Object.keys(saved.folders).length;
    $('folders').replaceChildren(...Object.keys(saved.folders).sort().map((repo, at) => {
      const row = el('div', 'opt-field');
      const label = el('label', 'opt-label', repo);
      const input = el('input', 'opt-input');
      label.htmlFor = input.id = 'folder-' + at;
      input.type = 'text';
      input.spellcheck = false;
      input.dataset.repo = repo;
      input.value = saved.folders[repo];
      const line = el('div', 'opt-step'), remove = el('button', 'prrui-btn', 'Remove');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove ' + repo);
      remove.addEventListener('click', () => removeFolder(repo));
      line.append(input, remove);
      row.append(label, line);
      return row;
    }));
  }

  // at once, keeping what is typed in the other folders
  async function removeFolder(repo: string) {
    const folders = Object.assign({}, (await SETTINGS.read()).folders);
    delete folders[repo];
    const typed = folderInputs().map((input) => [input.dataset.repo, input.value]);
    await SETTINGS.write({ folders });
    saved.folders = folders;
    drawFolders();
    folderInputs().forEach((input) => { const held = typed.find(([name]) => name === input.dataset.repo); if (held) input.value = held[1]!; });
    values();
    toast('Removed ' + repo + '.');
    $('new-repo').focus();
  }

  // a listed editor saves as it is chosen; a custom link is text, so it waits for Save
  async function chooseEditor() {
    linkRow();
    say('editor-error', '');
    if ($('editor').value !== 'custom') await saveEditor();
  }

  async function saveEditor(event?: Event) {
    if (event) event.preventDefault();
    const editor = $('editor').value, link = $('link').value.trim();
    const problem = editor === 'custom' ? EDITOR.patternProblem(link) : '';
    $('link').setAttribute('aria-invalid', String(Boolean(problem)));
    say('editor-error', problem);
    if (problem) { $('link').focus(); return; }
    await SETTINGS.write({ editor, link });
    Object.assign(saved, { editor, link });
    values();
    toast('Saved.');
  }

  async function saveFolder(event: Event) {
    event.preventDefault();
    const folders: Record<string, string> = {};
    const added = $('new-repo').value.trim().toLowerCase(), where = $('new-folder').value.trim();
    let problem: string | false = '', wrong: HTMLInputElement | null = null;
    const fields = folderInputs().concat($<HTMLInputElement>('new-repo'), $<HTMLInputElement>('new-folder'));
    fields.forEach((input) => { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); });
    folderInputs().forEach((input) => {
      const value = input.value.trim();
      if (!value) return;
      const bad = !problem && EDITOR.folderProblem(value);
      if (bad) { problem = input.dataset.repo + ': ' + bad; wrong = input; }
      folders[input.dataset.repo!] = value;
    });
    if (added || where) {
      const named = /^[a-z0-9._-]+\/[a-z0-9._-]+$/.test(added);
      const bad = !problem && (named ? EDITOR.folderProblem(where) : 'Give the repository as owner/repo.');
      if (bad) { problem = named ? added + ': ' + bad : bad; wrong = $<HTMLInputElement>(named ? 'new-folder' : 'new-repo'); }
      folders[added] = where;
    }
    say('folder-error', problem);
    if (problem) { wrong!.setAttribute('aria-invalid', 'true'); wrong!.setAttribute('aria-describedby', 'folder-error'); wrong!.focus(); return; }
    // a folder added from GitHub since this page was opened stays: only what was changed here is applied
    const next = Object.assign({}, (await SETTINGS.read()).folders);
    folderInputs().forEach((input) => {
      const repo = input.dataset.repo!, value = input.value.trim();
      if (value === saved.folders[repo]) return;
      if (value) next[repo] = value; else delete next[repo];
    });
    if (added) next[added] = where;
    await SETTINGS.write({ folders: next });
    saved.folders = next;
    $('new-repo').value = $('new-folder').value = '';
    drawFolders();
    values();
    toast('Saved.');
  }

  // ---- your data, out as one file and back
  // the page starts again from nothing, then says what happened
  const DELETED = 'prr.deleted';
  function deleteData() {
    const { button, once } = self.PRRUI.kit;
    const first = button('Export first');
    first.addEventListener('click', () => once(first, exportData));
    self.PRRUI.confirm.ask({
      title: 'Delete all data?',
      lines: ['Deletes your statuses, private notes, drafts and preferences from this browser. You cannot undo it.',
        'Nothing on GitHub changes. You will be asked to agree again before anything is sent to an AI.',
        'The settings file on your computer is not deleted, and your preferences come back from it.'],
      content: first, confirmLabel: 'Delete all data', danger: true, runningLabel: 'Deleting\u2026',
      opener: $('delete-data'),
      run: async () => {
        try { await BACKUP.deleteAll(); } catch (e) { toast('Could not delete your data. Try again.', 'error'); return; }
        sessionStorage.setItem(DELETED, '1');
        wiping = true;
        location.reload();
      }
    });
  }

  async function exportData() {
    let data: Awaited<ReturnType<typeof BACKUP.exportData>>;
    try { data = await BACKUP.exportData(); } catch (e) { toast('Could not export your data. Try again.', 'error'); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }));
    const link = el('a');
    link.href = url;
    link.download = 'better-code-review-' + data.made_at.slice(0, 10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Exported.');
  }

  async function importData() {
    const file = $('import-file').files![0];
    $('import-file').value = '';
    if (!file) return;
    // import redraws every field, which would lose what is typed and not saved
    if (unsaved()) { say('data-saved', 'You have unsaved changes above. Save them, or select Discard changes, then import.'); $('discard').hidden = false; return; }
    $('discard').hidden = true;
    say('data-saved', '');
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('This file is too large to be a Better Code Review export.');
      const text = await file.text();
      const theirs = Object.entries(await BACKUP.newPrompts(text));
      const one = theirs.length === 1;
      const use = !theirs.length || await self.PRRUI.confirm.ask({ title: one ? 'Use the ' + PROMPT_LIST.label(theirs[0]![0]) + ' in this file?' : 'Use the prompts in this file?',
        lines: ['Prompts tell your AI what to do. Cancel keeps yours and imports the rest.', ...theirs.flatMap(([id, words]) => (one ? [words] : [PROMPT_LIST.label(id), words]))],
        confirmLabel: one ? 'Use this prompt' : 'Use these prompts', opener: $('import') });
      const done = await BACKUP.importData(text, !use);
      saved = await SETTINGS.read();
      fill();
      const some = (n: number, one: string) => n + ' ' + one + (n === 1 ? '' : 's');
      toast((done.comments ? 'Imported ' + some(done.comments, 'comment') + '.' : 'Imported. Nothing on comments was new.') +
        (done.preferences ? ' Imported ' + some(done.preferences, 'preference') + '.' : '') +
        (done.kept ? ' Kept your own ' + some(done.kept, 'preference') + ' where the file differs.' : ''));
    } catch (e) { toast((e as Error).message, 'error'); }
  }

  function discard() {
    $('new-repo').value = $('new-folder').value = '';
    ['new-repo', 'new-folder', 'link'].forEach((id) => $(id).removeAttribute('aria-invalid'));
    ['editor-error', 'folder-error'].forEach((id) => say(id, ''));
    fill();
    $('discard').hidden = true;
    document.querySelectorAll<HTMLElement>('#prompts [id$="-undo"]').forEach((undo) => { undo.hidden = true; });
    say('data-saved', '');
    toast('Changes discarded.');
    $('import').focus();
  }

  // the fields as the saved settings have them
  function fill() {
    ['sounds_like', 'link'].forEach((id) => { $(id).value = saved[id as 'sounds_like' | 'link']; });
    $('editor').value = chosen(saved.editor);
    SWITCHES.forEach((id) => { $(id).checked = saved[id]; });
    linkRow();
    drawFolders();
    PROMPT_LIST.fill(saved.prompts);
    countSounds();
    values();
  }

  async function saveSounds(event: Event) {
    event.preventDefault();
    const text = $('sounds_like').value.trim();
    // text saved under the older, longer limit can be over it
    if (text.length > SOUNDS_LIMIT) { say('sounds-saved', 'Too long to save. Shorten it first.'); return; }
    await SETTINGS.write({ sounds_like: text });
    saved.sounds_like = text;
    values();
    say('sounds-saved', '');
    toast('Saved.');
  }

  async function saveFeature(event: Event) {
    const { id, checked } = event.target as HTMLInputElement;
    await SETTINGS.write({ [id]: checked });
    (saved as unknown as Record<string, unknown>)[id] = checked;
    values();
    toast('Saved.');
  }

  // one write for all of them, so GitHub's tabs change once
  async function saveAllAi() {
    const on = $('all_ai').checked;
    const can = AI_FEATURES.filter(offered);
    const changes = Object.fromEntries(can.map((id) => [id, on]));
    await SETTINGS.write(changes);
    Object.assign(saved, changes);
    can.forEach((id) => { $(id).checked = on; });
    values();
    toast('Saved.');
  }

  // ---- the settings file, which the helper reads and writes
  const askHost = (op: string, fields: object) => callHost(op, fields);
  const FILE_SAYS: Record<PrrFileState['status'], [string, string]> = {
    ok: ['In step', ''],
    none: ['Needs the helper', 'The file needs the helper. Until you install it, your preferences are kept in this browser only.'],
    old: ['Needs a newer helper', 'Your helper is older than this extension and cannot use the file. Update it under Helper. Your preferences are kept in this browser.'],
    newer: ['Needs a newer extension', C.protocolWords({ helper: C.version + 1 })],
    invalid: ['Not used', 'The file has a mistake, so it is not used and not changed. Correct it, then come back to this page.'],
    failed: ['Not working', 'The helper could not read or write the file. Your preferences are kept in this browser.']
  };
  const heldName = (key: string) => (key === 'link' ? 'editor link' : PROMPT_LIST.label(key.slice(8)));

  function showFile(state: PrrFileState) {
    const pending = Object.entries(state.pending || {}) as [string, string][];
    const [value, sentence] = FILE_SAYS[state.status];
    say('value-file', pending.length ? 'Waiting for your answer' : value);
    const skipped = state.skipped && state.skipped.length ? 'Your helper is too old to save these to the file: ' + state.skipped.join(', ') + '. Update it under Helper.' : '';
    say('file-status', sentence || skipped || (state.declined && state.declined.length ? 'Not used from the file: ' + state.declined.map(heldName).join(', ') + '. Change it in the file to be asked again.' : ''),
      state.status === 'invalid' ? 'danger' : undefined);
    if (state.shown) $('file-path').textContent = state.shown;
    $('file-open').hidden = state.status !== 'ok' && state.status !== 'invalid';
    $('file-problems').replaceChildren(...(state.problems || []).map((problem) => el('li', '', problem)));
    $('file-problems').hidden = !(state.problems || []).length;
    $('file-pending').replaceChildren(...pending.map(([key, text]) => {
      const box = el('div', 'opt-step'), look = el('button', 'prrui-btn', 'Review');
      look.type = 'button';
      look.setAttribute('aria-label', 'Review the new ' + heldName(key) + ' from the settings file');
      look.addEventListener('click', async () => {
        const yes = await self.PRRUI.confirm.ask(key !== 'link'
          ? { title: 'Use the ' + heldName(key) + ' in the settings file?', lines: [key === 'prompts.review' ? 'It tells your AI what to do in an AI review. Cancel keeps your prompt.' : 'Prompts tell your AI what to do. Cancel keeps your prompt.', text], confirmLabel: 'Use this prompt', opener: look }
          : { title: 'Use the editor link in the settings file?', lines: ['Open in editor opens this link on your computer. Cancel keeps what you have.', text], confirmLabel: 'Use this link', opener: look });
        showFile(await self.PRR_SETTINGS_FILE.answer(askHost, key, text, Boolean(yes)));
        // the button goes once it is answered
        if (!look.isConnected && document.activeElement === document.body) show('h-file');
        await refresh();
      });
      box.append(el('span', '', 'The file has a new ' + heldName(key) + '.'), look);
      return box;
    }));
  }

  const syncFile = async () => { if (!wiping) showFile(await self.PRR_SETTINGS_FILE.sync(askHost)); };

  async function copy(text: string, said: string) {
    try { await navigator.clipboard.writeText(text); say(said, 'Copied.'); }
    catch (e) { say(said, 'Could not copy. Select the text instead.', 'danger'); }
  }

  // saved somewhere else while this page is open: fields nobody has typed in follow
  async function refresh() {
    const now = await SETTINGS.read();
    SWITCHES.forEach((id) => { saved[id] = now[id]; $(id).checked = now[id]; });
    PROMPT_LIST.follow(now.prompts);
    saved.prompts = now.prompts;
    if ($('sounds_like').value.trim() === saved.sounds_like && now.sounds_like !== saved.sounds_like) { saved.sounds_like = $('sounds_like').value = now.sounds_like; countSounds(); }
    if ($('editor').value === chosen(saved.editor) && $('link').value.trim() === saved.link) {
      Object.assign(saved, { editor: now.editor, link: now.link });
      $('editor').value = chosen(now.editor);
      $('link').value = now.link;
      linkRow();
    }
    if (JSON.stringify(now.folders) !== JSON.stringify(saved.folders)) {
      const typed = folderInputs().filter((input) => input.value.trim() !== saved.folders[input.dataset.repo!]).map((input) => [input.dataset.repo, input.value]);
      const focused = document.activeElement && (document.activeElement as HTMLElement).dataset.repo;
      saved.folders = now.folders;
      drawFolders();
      folderInputs().forEach((input) => {
        const held = typed.find(([repo]) => repo === input.dataset.repo);
        if (held) input.value = held[1]!;
        if (input.dataset.repo === focused) input.focus();
      });
    }
    values();
  }

  // Several panels can be open at once, some of them hidden, so the request names this tab and only this tab's panel takes it (panel.ts).
  // Chrome opens the panel only for a press, so open is called before anything is awaited. The time makes every press a new value.
  let ownTab: number | undefined;
  const findTab = chrome.tabs.getCurrent().then((tab) => { ownTab = tab && tab.id; }).catch(() => { /* replayTour says how */ });
  async function replayTour() {
    try {
      if (ownTab === undefined) await findTab;
      // not awaited: names this tab's own panel before it loads, so the worker cannot swap it mid-tour
      chrome.sidePanel.setOptions({ tabId: ownTab!, path: 'panel/panel.html?tab=' + ownTab, enabled: true });
      const opened = chrome.sidePanel.open({ tabId: ownTab! });
      chrome.storage.local.set({ 'prr.tour': { tab: ownTab, at: Date.now() } });
      await opened;
      toast('The tour is in the side panel.');
    } catch (e) {
      // any panel may take this one, as nobody knows which tab the user will open it in
      chrome.storage.local.set({ 'prr.tour': 'due' });
      toast('Chrome did not open the side panel. Select the Better Code Review icon in the browser toolbar to start the tour.', 'error');
    }
  }

  async function start() {
    $('replay-tour').addEventListener('click', replayTour);
    const close = self.PRRUI.kit.button('Got it', { id: 'shared-note-close' });
    close.addEventListener('click', () => {
      chrome.storage.local.set({ [SHARED_SEEN]: true });
      $('shared-note').hidden = true;
      $('h-editor').focus();
    });
    $('shared-note').append(close);
    PROMPT_LIST.draw($('prompts'), $('ai-prompts'), running);
    saved = await SETTINGS.read();
    platform = chrome.runtime.getPlatformInfo ? (await chrome.runtime.getPlatformInfo()).os : '';
    fill();
    if (chrome.storage.onChanged) chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[SETTINGS.KEY]) refresh().then(syncFile); });
    window.addEventListener('focus', syncFile);
    $('file-copy').addEventListener('click', () => copy($('file-path').textContent!, 'file-said'));
    $('folder-prompt-copy').addEventListener('click', () => copy($('folder-prompt').textContent!, 'folder-prompt-said'));
    $('file-open').addEventListener('click', async () => {
      const reply = await callHost(C.op.SETTINGS_OPEN);
      say('file-said', reply.ok ? 'Opened in your editor.' : reply.detail || 'The file could not be opened.', reply.ok ? undefined : 'danger');
    });
    // your-ai.js may have answered already
    const heard = () => { connected = self.PRR_AI_STATE === 'ready'; values(); checklist(); if (lastHello) setup(lastHello); };
    document.addEventListener('prr:ai', heard);
    document.addEventListener('prr:allowed', afterAllowed);
    heard();
    $('version').textContent = 'Version ' + chrome.runtime.getManifest().version;
    // any link to a heading here, also one drawn later: the browser alone would not open a closed row or move the focus
    document.addEventListener('click', (event) => {
      const link = (event.target as Element).closest('a[href^="#h-"]');
      if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      show(link.getAttribute('href')!.slice(1));
    });
    const asked = () => {
      const id = ({ '#ai': 'h-ai', '#helper': 'h-helper' } as Record<string, string>)[location.hash] || location.hash.slice(1);
      if (/^h-[a-z]+$/.test(id) && document.getElementById(id)) show(id);
    };
    asked();
    window.addEventListener('hashchange', asked);
    $('helper-allow').addEventListener('click', allowHelper);
    $('helper-ai').addEventListener('click', async () => {
      if (await self.PRR_SWITCH.helperAiAgreed()) { await self.PRR_SWITCH.hideHelperAi(); await offerHelperAi(true); return; }
      const yes = await self.PRRUI.confirm.ask({ title: 'Use the helper’s AI?', lines: HELPER_AI, confirmLabel: 'Agree', opener: $('helper-ai'), run: () => self.PRR_SWITCH.agreeHelperAi() });
      if (yes) await offerHelperAi(true);
    });
    $('commands-copy').addEventListener('click', () => copyText($('commands-json').textContent + '\n'));
    SWITCHES.forEach((id) => $(id).addEventListener('change', saveFeature));
    $('all_ai').addEventListener('change', saveAllAi);
    $('editor').addEventListener('change', chooseEditor);
    $('export').addEventListener('click', exportData);
    $('delete-data').addEventListener('click', deleteData);
    $('import').addEventListener('click', () => $('import-file').click());
    $('import-file').addEventListener('change', importData);
    $('sounds_like').addEventListener('input', countSounds);
    $('discard').addEventListener('click', discard);
    const savers: Record<string, (event: Event) => unknown> = { editor: saveEditor, folder: saveFolder, sounds: saveSounds };
    Object.keys(savers).forEach((key) => $(key + '-form').addEventListener('submit', savers[key]));
    $('sounds-form').addEventListener('input', () => say('sounds-saved', ''));
    $('recheck').addEventListener('click', () => { helper(true); conventions(); syncFile(); });
    window.addEventListener('beforeunload', (event) => { if (!wiping && unsaved()) event.preventDefault(); });
    document.documentElement.dataset.ready = 'true';
    await helper();
    await conventions();
    await syncFile();
    setInterval(again, AGAIN_MS);
    document.addEventListener('visibilitychange', again);
    if (sessionStorage.getItem(DELETED)) {
      sessionStorage.removeItem(DELETED);
      show('h-data');
      toast('All data deleted.');
    }
  }

  start();
})();
