// The top and foot of the side panel: the on/off switch, what has to be put right if anything does, Preferences, the AI offer and the links.
// what the panel reads from the helper's answers
interface PanelReply { v?: number; ok?: boolean; tools?: { gh?: boolean }; signed_in?: boolean }
(function () {
  'use strict';
  const S = self.PRR_SWITCH;
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  const button = $('switch'), status = $('status'), preferences = $('preferences');
  const OFF = 'Better Code Review is off, so nothing is added to GitHub. This panel still works.';

  function show(on: boolean) {
    button.setAttribute('aria-checked', String(on));
    S.agreed().then((agreed: boolean) => {
      // until the person agrees there is nothing to switch
      button.hidden = !agreed;
      $('consent').hidden = agreed;
      $('switch-state').textContent = agreed ? (on ? 'On' : 'Off') : '';
      status.textContent = on && agreed ? '' : agreed ? OFF : 'Not turned on yet. Read what it uses, then turn it on.';
    });
  }
  $('consent').addEventListener('click', () => window.open('../consent/consent.html', '_blank', 'noopener'));
  // a button, so Space and Enter press it; the service worker and every GitHub tab hear the change from storage
  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-checked') !== 'true';
    show(next);
    S.write(next).catch(() => S.read().then(show));
  });
  S.watch((on: boolean) => { show(on); if (!on) { $('your-ai').hidden = true; return; } check(); offer(); });
  S.ready.then(show).then(() => { document.documentElement.dataset.ready = 'true'; });

  // Asked when the panel is drawn and when you come back to it. Only what a person has to put right is said.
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
  function ask(op: string, then: (reply: PanelReply) => void) {
    try {
      chrome.runtime.sendNativeMessage(C.hostName, { v: C.version, op, caller: 'extension' }, (reply: PanelReply | undefined) => {
        const failed = chrome.runtime.lastError;
        // no helper is a normal way to use the extension, so it is not a problem to report
        if (failed) { absent(/not found/i.test(failed.message || '')); return; }
        absent(false);
        if (reply && reply.v !== C.version) {
          say(C.protocolWords(), ' ', link('How to update', GUIDE + '#update'));
        } else if (reply) {
          then(reply);
        }
      });
    } catch (e) { absent(!chrome.runtime.sendNativeMessage); /* not allowed yet, so not set up */ }
  }
  function check() {
    $('flash').hidden = true;
    S.agreed().then((agreed: boolean) => {
      if (agreed) ask(C.op.HELLO, (hello) => {
        if (!hello.ok || (hello.tools && hello.tools.gh === false)) return;
        ask('github_signed_in', (github) => {
          if (github.signed_in === false) say('GitHub is not signed in on this computer. Run ', code('gh auth login'), ' in a terminal, then reload the GitHub page. ', link('Open Preferences', '../options/options.html#helper'));
        });
      });
    });
  }
  check();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { check(); offer(); } });
  if (chrome.commands) chrome.commands.getAll((all) => {
    const set = (all || []).find((one) => one.name === 'open-side-panel');
    if (set && set.shortcut) { $('shortcut').textContent = set.shortcut; $('shortcut-line').hidden = false; }
    // Chrome before 141 cannot close a side panel, so there the shortcut only opens it
    if ('close' in (chrome.sidePanel || {})) $('shortcut-does').textContent = 'opens and closes this panel';
  });
  // the offer to set up an AI goes for good once dismissed: Preferences is still the way in
  const DISMISSED = 'prr.ai.setupDismissed';
  // One row, so there is never more than one offer: the helper first, as setting it up asks about an AI too. It does not run on Windows.
  let helperOffer = false;
  function absent(is: boolean) {
    chrome.runtime.getPlatformInfo().then(({ os }) => {
      if (helperOffer === (is && os !== 'win')) return;
      helperOffer = !helperOffer;
      const words = helperOffer ? 'Set up the helper' : 'Connect your AI';
      Object.assign($<HTMLAnchorElement>('your-ai-link'), { textContent: words + ' (optional)', href: '../options/options.html#' + (helperOffer ? 'helper' : 'ai') });
      $('your-ai-dismiss').setAttribute('aria-label', 'Dismiss ' + words);
      offer();
    });
  }
  // Nothing is offered before the person has agreed, or while the extension is off.
  function offer() {
    if (chrome.runtime.sendMessage) Promise.all([S.agreed(), S.read(), new Promise<Record<string, unknown>>((done) => chrome.storage.local.get(DISMISSED, done as (got: { [key: string]: unknown }) => void))]).then(([agreed, on, got]) => {
      if (agreed && on && !(got && got[DISMISSED])) chrome.runtime.sendMessage({ v: C.version, type: 'ai.hello' }, (reply) => { $('your-ai').hidden = !(reply && reply.ai && (helperOffer || reply.ai.state === 'none')); });
    });
  }
  offer();
  $('your-ai-dismiss').addEventListener('click', () => {
    chrome.storage.local.set({ [DISMISSED]: true });
    $('your-ai').hidden = true;
    preferences.focus();
  });

  // the preferences page is the manifest's options page (options/options.html), opened in its own tab
  preferences.addEventListener('click', () => {
    if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
    else window.open('../options/options.html', '_blank', 'noopener');
  });
})();
