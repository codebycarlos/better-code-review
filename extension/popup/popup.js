// The toolbar popup: the on/off switch, one line saying what the state means, the side panel and the preferences page.
(function () {
  'use strict';
  const S = self.PRR_SWITCH;
  const $ = (id) => document.getElementById(id);
  const button = $('switch'), status = $('status'), panel = $('open-panel'), preferences = $('preferences');
  const WORDS = { on: 'On', off: 'Off: GitHub looks as it does without the extension' };
  const buildFromInstall = String(chrome.runtime.getManifest().version_name ?? '');
  $('build').textContent = 'Build ' + (/^[\w.+-]{1,40}$/.test(buildFromInstall) ? buildFromInstall : 'dev');

  function show(on) {
    button.setAttribute('aria-checked', String(on));
    status.textContent = on ? WORDS.on : WORDS.off;
  }
  // a button, so Space and Enter press it; the service worker and every GitHub tab hear the change from storage
  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-checked') !== 'true';
    show(next);
    S.write(next).catch(() => S.read().then(show));
  });
  S.watch(show);
  S.ready.then(show);

  // Asked once the popup is drawn. Only the two things a person has to put right are said, as the Reviewers row says them.
  const C = self.PRR_CONTRACT;
  const note = $('helper');
  function say(...parts) {
    note.replaceChildren(...parts);
    note.hidden = false;
  }
  function missing() {
    const code = document.createElement('code');
    code.textContent = './install';
    say('Run ', code, ' in the extension folder');
  }
  function answered(reply) {
    const failed = chrome.runtime.lastError;
    if (failed) {
      if (/not found|forbidden/i.test(failed.message)) missing();
      return;
    }
    const otherVersion = reply ? reply.v !== C.version : false;
    if (otherVersion) say(C.protocolWords());
  }
  // the switch works with no helper
  try { chrome.runtime.sendNativeMessage(C.hostName, { v: C.version, op: C.op.HELLO, caller: 'extension' }, answered); } catch (e) { /* no native messaging here */ }

  // the tab is read now: Chrome opens a side panel only straight from the click, with no wait in between
  let tabId = null;
  const canOpen = chrome.sidePanel ? !!chrome.tabs : false;
  if (canOpen) chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => { tabId = tabs && tabs[0] ? tabs[0].id : null; });
  else panel.hidden = true;
  panel.addEventListener('click', () => {
    if (tabId === null) return;
    chrome.sidePanel.open({ tabId }).then(() => window.close(), () => {});
  });

  // the preferences page is the manifest's options page (options/options.html), opened in its own tab
  preferences.addEventListener('click', () => {
    if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
    else window.open('../options/options.html', '_blank', 'noopener');
  });
})();
