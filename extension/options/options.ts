// The preferences page (Chrome's options page for the extension): the extension's own settings, kept in chrome.storage.local,
// and the helper's state.
// Text from the helper or a review reaches the page only through textContent.
'use strict';
type OptSettings = Awaited<ReturnType<typeof PRR_SETTINGS.read>>
type OptFeature = 'hide_copilot'
interface OptHello {
  v?: number; ok?: boolean; state?: string; detail?: string; host_version?: string; helper?: number; signed_in?: boolean
  tools?: { gh?: boolean }
  reviews_folder?: string; default_reviews_folder?: string; install_folder?: string; log_file?: string
  saved?: boolean; opened?: boolean; path?: string; message?: string; deleted?: boolean
  ais?: string[]
}
interface OptLine { cmd?: string; link?: string; href?: string; text?: string }
(function () {
  const C = self.PRR_CONTRACT;
  const SETTINGS = self.PRR_SETTINGS;
  const EDITOR = self.PRR_EDITOR;
  const DATA = self.PRR_DATA;
  const PROMPT_LIST = self.PRR_PROMPT_LIST;
  const el = PRR.el;
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  const TROUBLE = 'https://github.com/codebycarlos/better-code-review/blob/main/docs/guides/troubleshooting.md';
  const SWITCHES: OptFeature[] = ['hide_copilot'];
  const REPO = 'https://github.com/codebycarlos/better-code-review';
  // the AIs the helper can run, with what each needs
  const AIS = {
    claude: { name: 'Claude Code', needs: 'You also need Claude Code, signed in.' },
    other: { name: 'Another agent adapter', needs: 'After you install the helper, choose Other under Your agent adapter and press Copy prompt. Your AI coding tool then writes the adapter.' },
    none: { name: 'No agent', needs: '' }
  };
  type HelperAi = keyof typeof AIS;
  const WINDOWS = 'The helper doesn\u2019t work on Windows. Everything else does.';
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

  // what has just been done, under the section that did it. A problem that stays is written where it is instead
  const banner = (words: string, tone: PrrBannerTone, panel: string) => self.PRRUI.banner.show(words, tone, $('panel-' + panel));
  const done = (button: HTMLElement | null, word: string, panel: string) => self.PRRUI.banner.done(button, word, $('panel-' + panel));
  async function copyText(text: string, button: HTMLElement) {
    try { await navigator.clipboard.writeText(text); done(button, 'Copied', 'helper'); }
    catch (e) { banner('Could not copy. Select the text instead.', 'error', 'helper'); }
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
        copy.addEventListener('click', () => copyText(line.cmd!, copy));
        row.append(el('code', 'opt-cmd', line.cmd), copy);
        parent.appendChild(row);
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
  function checklist() {
    const list = $('helper-checks');
    list.hidden = !status;
    if (!status) { list.replaceChildren(); return; }
    const { github } = status;
    const rows = [item(true, 'Connected to Chrome')];
    if (github === 'ok') rows.push(item(true, 'GitHub signed in'));
    else if (github === 'signed-out') rows.push(item(false, 'GitHub not signed in', [{ text: 'Run this in a terminal, then press Check again.' }, { cmd: 'gh auth login' }]));
    else rows.push(item(false, 'GitHub command line tool (gh) not installed', [{ text: 'Reviews and comments need it. Install it, sign in, then press Check again.' }, { cmd: 'brew install gh' }, { cmd: 'gh auth login' },
      { link: 'Without Homebrew, get it from cli.github.com', href: 'https://cli.github.com' }]));
    list.replaceChildren(...rows);
  }

  // what Delete all data removes, in the row and in its warning. A reviews folder you chose yourself stays.
  let kept: OptHello | null = null;
  function deletes() {
    const words = 'Deleting removes your statuses, unsent drafts and preferences from this browser';
    if (!kept || !kept.default_reviews_folder) return words + '.';
    return words + ', and the helper\u2019s saved reviews and log. ' + (kept.reviews_folder !== kept.default_reviews_folder
      ? 'Your reviews folder, ' + kept.reviews_folder + ', is left alone.'
      : 'It also removes everything in ' + kept.default_reviews_folder + ', including any files you added there.');
  }

  // where the helper is and what it keeps, from its hello
  function helperCard(hello: OptHello | null) {
    $('helper-card').hidden = !hello;
    kept = hello;
    $('delete-words').textContent = deletes();
    if (!hello) return;
    $('card-version').textContent = hello.host_version || 'Unknown';
    $('card-install').textContent = hello.install_folder || 'Unknown';
    $('card-log').textContent = hello.log_file || 'Unknown';
    if (document.activeElement !== $('reviews-folder')) $('reviews-folder').value = hello.reviews_folder || '';
  }
  async function openLogs() {
    const reply = await callHost('open_logs', {});
    say('card-note', reply.opened ? 'Opened the log.' : 'Could not open the log. It is at ' + (reply.path || $('card-log').textContent) + '.');
  }
  // null is the default folder. A refused folder leaves the old one in use.
  async function setReviewsFolder(folder: string | null) {
    const reply = await callHost('set_reviews_folder', { folder });
    if (!reply.saved) { say('card-note', reply.message || 'Could not save the reviews folder.', 'error'); return; }
    $('reviews-folder').value = reply.reviews_folder || '';
    if (kept) kept.reviews_folder = reply.reviews_folder;
    $('delete-words').textContent = deletes();
    say('card-note', 'Saved. Nothing already there was moved.');
  }

  // checked: the person asked, so say the result even when nothing changed
  async function helper(checked?: boolean) {
    await lookForHelper();
    if (!checked) return;
    const status = $('helper-status');
    if (status.hidden) done($('recheck'), 'Checked', 'helper');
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

  // the steps to install or update the helper from this version's release
  function steps(update: boolean): OptLine[] {
    if (platform === 'win') return [{ text: WINDOWS }];
    const id = chrome.runtime.id;
    const watching = { text: 'This page notices when it is done.' };
    if (release === 'no') {
      return [{ text: update ? 'The update is not ready yet. Try again later.' : 'There is no download for this version yet. Try again later.' }];
    }
    const other = id === (C.storeId || C.keyId) ? '' : ' --extension-id ' + id;
    const lines: OptLine[] = [{ text: 'The helper needs the GitHub command line tool (gh), signed in with gh auth login.' }, { text: 'Chrome cannot install it for you, so run this one command in a terminal. It downloads this version of the helper, checks the download and installs it.' },
      { cmd: 'curl -fsSL ' + download() + ' | sh' + (other && ' -s --' + other) },
      watching];
    if (update) lines.unshift({ text: 'To update the helper, run the command again.' });
    return lines;
  }

  // which AI to connect, then the steps for it
  function installer(parent: HTMLElement) {
    const set = el('fieldset', 'opt-set'), after = el('div', 'opt-help-steps');
    const draw = () => {
      after.replaceChildren();
      const { needs } = AIS[chosenAi];
      help(after, [{ text: 'You need macOS or Linux and the GitHub command line tool (gh), signed in.' + (needs ? ' ' + needs : '') }, ...steps(false)]);
    };
    set.appendChild(el('legend', 'opt-label', 'Do you also want to connect an agent adapter? (optional)'));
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
      if (answered(await callHost('hello', {})) !== waiting) await lookForHelper(true);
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
      $('helper-warn').hidden = !other;
      status = null;
      checklist();
      helperCard(null);
      return;
    }
    const update = hello.state === 'protocol' && !newer(hello);
    waiting = update && platform !== 'win' ? answered(hello) : '';
    const lines = guidance(hello);
    let github: Github = hello.tools && hello.tools.gh === false ? 'no-gh' : 'ok';
    if (hello.ok && github === 'ok' && (await callHost('github_signed_in', {})).signed_in === false) github = 'signed-out';
    status = hello.ok ? { github, ais: hello.ais } : null;
    checklist();
    helperCard(hello.ok ? hello : null);
    if (update) { await findRelease(); lines.push(...steps(true)); }
    // the first line is the status, so the box below does not say it again
    const connected = hello.ok && !update && was ? 'The helper is connected.' : '';
    say('helper-status', hello.ok ? connected : lines.shift()!.text);
    $('helper-status').hidden = hello.ok! && !connected;
    fillHelp(lines);
    if (connected && chosenAi !== 'none' && self.PRR_AI_STATE !== 'ready') {
      document.dispatchEvent(new CustomEvent('prr:pick-ai', { detail: chosenAi }));
      const next = el('a', '', chosenAi === 'other' ? 'Next, connect your agent adapter' : 'Next, connect ' + AIS[chosenAi].name);
      next.href = '#h-ai';
      next.addEventListener('click', (event) => { event.preventDefault(); show('h-ai'); });
      $('helper-status').append(' ', next);
    }
    const box = $('helper-help');
    const fine = box.hidden && github === 'ok';
    label(!hello.ok ? (hello.state === 'protocol' ? 'version' : 'failed') : update ? 'update' : fine ? 'connected' : 'attention', hello.ok ? 'Version ' + String(hello.host_version || 'unknown') : '');
    $('helper-warn').hidden = hello.ok! && fine;
  }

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
  }

  const unsaved = () => Boolean(saved) && (PROMPT_LIST.unsaved() || $('editor').value !== chosen(saved.editor) || $('link').value.trim() !== saved.link);

  const chosen = (editor: string) => (EDITOR.EDITORS[editor as PrrEditorKey] ? editor : '');
  const linkRow = () => { $('link-row').hidden = $('editor-save').hidden = $('editor').value !== 'custom'; };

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
    done($('editor-save'), 'Saved', 'editor');
  }

  // ---- your data
  // the page starts again from nothing, then says what happened
  const DELETED = 'prr.deleted';
  function deleteData() {
    self.PRRUI.confirm.ask({
      title: 'Delete all data?',
      lines: [deletes() + ' You cannot undo it.',
        'Nothing on GitHub changes. You will be asked to agree again before anything is sent to an agent.'],
      confirmLabel: 'Delete all data', danger: true, runningLabel: 'Deleting\u2026',
      opener: $('delete-data'),
      run: async () => {
        // the helper goes first: if it refuses, nothing is deleted
        let left = '';
        if (status) {
          const reply = await callHost('delete_data', {});
          if (!reply.deleted) { banner(reply.message || 'The helper could not delete its data. Try again.', 'error', 'data'); return; }
          left = reply.message || '';
        }
        sessionStorage.setItem(DELETED + '.note', left);
        try { await DATA.deleteAll(); } catch (e) { banner('Could not delete your data. Try again.', 'error', 'data'); return; }
        sessionStorage.setItem(DELETED, '1');
        wiping = true;
        location.reload();
      }
    });
  }

  // the fields as the saved settings have them
  function fill() {
    $('link').value = saved.link;
    $('editor').value = chosen(saved.editor);
    SWITCHES.forEach((id) => { $(id).checked = saved[id]; });
    linkRow();
    PROMPT_LIST.fill(saved.prompts);
  }

  async function saveFeature(event: Event) {
    const box = event.target as HTMLInputElement, { id, checked } = box;
    await SETTINGS.write({ [id]: checked });
    (saved as unknown as Record<string, unknown>)[id] = checked;
    self.PRRUI.banner.show('Saved.', 'success', box.closest<HTMLElement>('.opt-panel')!);
  }

  // saved somewhere else while this page is open: fields nobody has typed in follow
  async function refresh() {
    const now = await SETTINGS.read();
    SWITCHES.forEach((id) => { saved[id] = now[id]; $(id).checked = now[id]; });
    PROMPT_LIST.follow(now.prompts);
    saved.prompts = now.prompts;
    if ($('editor').value === chosen(saved.editor) && $('link').value.trim() === saved.link) {
      Object.assign(saved, { editor: now.editor, link: now.link });
      $('editor').value = chosen(now.editor);
      $('link').value = now.link;
      linkRow();
    }
  }

  function replayTour() {
    chrome.tabs.create({ url: chrome.runtime.getURL('tour/tour.html') });
  }

  async function start() {
    $('replay-tour').addEventListener('click', replayTour);
    PROMPT_LIST.draw($('prompts'));
    saved = await SETTINGS.read();
    platform = chrome.runtime.getPlatformInfo ? (await chrome.runtime.getPlatformInfo()).os : '';
    fill();
    if (chrome.storage.onChanged) chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[SETTINGS.KEY]) refresh(); });
    // your-ai.js may have answered already
    const heard = () => checklist();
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
    let wanted = '';
    const asked = () => {
      const id = ({ '#ai': 'h-ai', '#helper': 'h-helper' } as Record<string, string>)[location.hash] || location.hash.slice(1);
      if (/^h-[a-z]+$/.test(id) && document.getElementById(id)) { wanted = id; show(id); }
      // off the address again, so the same link works a second time
      if (location.hash) history.replaceState(null, '', location.pathname);
    };
    asked();
    window.addEventListener('hashchange', asked);
    $('helper-allow').addEventListener('click', allowHelper);
    SWITCHES.forEach((id) => $(id).addEventListener('change', saveFeature));
    $('editor').addEventListener('change', chooseEditor);
    $('delete-data').addEventListener('click', deleteData);
    $('open-logs').addEventListener('click', openLogs);
    $('reviews-form').addEventListener('submit', (event) => { event.preventDefault(); setReviewsFolder($('reviews-folder').value.trim()); });
    $('reviews-default').addEventListener('click', () => { setReviewsFolder(null); });
    const savers: Record<string, (event: Event) => unknown> = { editor: saveEditor };
    Object.keys(savers).forEach((key) => $(key + '-form').addEventListener('submit', savers[key]));
    $('recheck').addEventListener('click', () => { helper(true); });
    window.addEventListener('beforeunload', (event) => { if (!wiping && unsaved()) event.preventDefault(); });
    document.documentElement.dataset.ready = 'true';
    await helper();
    // what the helper said may have drawn that heading, or moved it off the screen
    if (wanted && [document.body, $(wanted)].includes(document.activeElement as HTMLElement)) show(wanted);
    setInterval(again, AGAIN_MS);
    document.addEventListener('visibilitychange', again);
    if (sessionStorage.getItem(DELETED)) {
      sessionStorage.removeItem(DELETED);
      show('h-data');
      banner(sessionStorage.getItem(DELETED + '.note') || 'All data deleted.', 'success', 'data');
      sessionStorage.removeItem(DELETED + '.note');
    }
  }

  start();
})();
