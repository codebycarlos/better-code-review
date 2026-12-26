// The toolbar popup: the on/off switch, what has to be put right if anything does, the side panel and the preferences page.
// what the popup reads from the helper's answers
interface PopupReply { v?: number; ok?: boolean; tools?: { gh?: boolean }; signed_in?: boolean }
(function () {
  'use strict';
  const S = self.PRR_SWITCH;
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  const button = $('switch'), status = $('status'), panel = $('open-panel'), preferences = $('preferences');
  const OFF = 'Better Code Review is off.';
  const canOpen = chrome.sidePanel ? !!chrome.tabs : false;

  function show(on: boolean) {
    button.setAttribute('aria-checked', String(on));
    S.agreed().then((agreed: boolean) => {
      // until the person agrees there is nothing to switch
      button.hidden = !agreed;
      $('consent').hidden = agreed;
      $('switch-state').textContent = agreed ? (on ? 'On' : 'Off') : '';
      status.textContent = on ? '' : agreed ? OFF : 'Not turned on yet.';
      panel.hidden = !canOpen || !agreed;
      preferences.className = agreed ? 'prrui-btn' : 'pop-link';
    });
  }
  $('consent').addEventListener('click', () => window.open('../consent/consent.html', '_blank', 'noopener'));
  // a button, so Space and Enter press it; the service worker and every GitHub tab hear the change from storage
  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-checked') !== 'true';
    show(next);
    S.write(next).catch(() => S.read().then(show));
  });
  S.watch((on: boolean) => { show(on); if (!on) $('your-ai').hidden = true; });
  S.ready.then(show).then(() => { document.documentElement.dataset.ready = 'true'; });

  // Asked once the popup is drawn. Only what a person has to put right is said. The side panel and Preferences need neither
  // the helper nor gh, so their buttons stay.
  const C = self.PRR_CONTRACT;
  const code = (text: string) => {
    const node = document.createElement('code');
    node.textContent = text;
    return node;
  };
  const GUIDE = 'https://github.com/codebycarlos/better-code-review/blob/main/docs/guides/getting-started.md';
  const link = (text: string, href: string) => Object.assign(document.createElement('a'), { textContent: text, href, target: '_blank', rel: 'noopener' });
  function say(...parts: (Node | string)[]) {
    $('helper').replaceChildren(...parts);
    $('flash').hidden = false;
  }
  // the switch works with no helper
  function ask(op: string, then: (reply: PopupReply) => void) {
    try {
      chrome.runtime.sendNativeMessage(C.hostName, { v: C.version, op, caller: 'extension' }, (reply: PopupReply | undefined) => {
        const failed = chrome.runtime.lastError;
        // no helper is a normal way to use the extension, so it is not a problem to report
        if (failed) return;
        if (reply && reply.v !== C.version) {
          say(C.protocolWords(), ' ', link('How to update', GUIDE + '#update'));
        } else if (reply) {
          then(reply);
        }
      });
    } catch (e) { /* no native messaging here */ }
  }
  S.agreed().then((agreed: boolean) => {
    if (agreed) ask(C.op.HELLO, (hello) => {
      if (!hello.ok || (hello.tools && hello.tools.gh === false)) return;
      ask('github_signed_in', (github) => {
        if (github.signed_in === false) say('GitHub is not signed in on this computer. Run ', code('gh auth login'), ' in a terminal, then reload the GitHub page. ', link('Open Preferences', '../options/options.html#helper'));
      });
    });
  });
  if (chrome.commands) chrome.commands.getAll((all) => {
    const set = (all || []).find((one) => one.name === 'open-side-panel');
    if (set && set.shortcut) { $('shortcut').textContent = set.shortcut; $('shortcut').hidden = false; }
  });
  // what the number on the toolbar icon counts
  if (chrome.action && chrome.action.getBadgeText) chrome.action.getBadgeText({}, (text: string) => {
    const n = Number.parseInt(text, 10);
    if (!n) return;
    $('unsent').textContent = text + (n === 1 ? ' pull request' : ' pull requests') + ' with unsubmitted comments';
    $('unsent').hidden = false;
  });
  // the offer to set up an AI goes for good once dismissed: Preferences is still the way in
  const DISMISSED = 'prr.ai.setupDismissed';
  // Nothing is offered before the person has agreed, or while the extension is off.
  if (chrome.runtime.sendMessage) Promise.all([S.agreed(), S.read(), new Promise<Record<string, unknown>>((done) => chrome.storage.local.get(DISMISSED, done as (got: { [key: string]: unknown }) => void))]).then(([agreed, on, got]) => {
    if (agreed && on && !(got && got[DISMISSED])) chrome.runtime.sendMessage({ v: C.version, type: 'ai.hello' }, (reply) => { $('your-ai').hidden = !(reply && reply.ai && reply.ai.state === 'none'); });
  });
  $('your-ai-dismiss').addEventListener('click', () => {
    chrome.storage.local.set({ [DISMISSED]: true });
    $('your-ai').hidden = true;
    preferences.focus();
  });

  // the tab is read now: Chrome opens a side panel only straight from the click, with no wait in between
  let tabId: number | null | undefined = null;
  if (canOpen) chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => { tabId = tabs && tabs[0] ? tabs[0].id : null; });
  panel.addEventListener('click', () => {
    const failed = () => say('The side panel did not open. Go to a GitHub tab and try again.');
    if (tabId === null) return failed();
    chrome.sidePanel.open({ tabId: tabId! }).then(() => window.close(), failed);
  });

  // the preferences page is the manifest's options page (options/options.html), opened in its own tab
  preferences.addEventListener('click', () => {
    if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
    else window.open('../options/options.html', '_blank', 'noopener');
  });
})();
