// The on/off switch and what the person has agreed to. Nothing is on until they agree on the consent page; after that it is on unless switched off.
// The service worker, the content scripts (at document_start, so the flag is usually read before they draw) and the extension's own pages load this file.
(function (root) {
  'use strict';
  if (root.PRR_SWITCH) return;
  const KEY = 'prr.enabled';
  // raise a version when what is read or sent changes, so the person is asked again
  const CONSENT = 'prr.consent', CONSENT_VERSION = 1;
  const AI_CONSENT = 'prr.consent.ai', AI_CONSENT_VERSION = 1;
  // the helper's own command is agreed to apart from Your AI, so Disconnect there does not leave it behind
  const HELPER_CONSENT = 'prr.consent.helperAi';
  const S = (root.PRR_SWITCH = { KEY, value: null });

  const get = (key) => new Promise((resolve) => {
    try {
      chrome.storage.local.get(key, (got) => resolve(chrome.runtime.lastError ? undefined : (got || {})[key]));
    } catch (e) { resolve(undefined); }
  });
  const answer = (version) => ({ version, at: new Date().toISOString() });

  S.agreed = () => get(CONSENT).then((said) => !!said && said.version === CONSENT_VERSION);
  S.agree = () => chrome.storage.local.set({ [CONSENT]: answer(CONSENT_VERSION) });
  S.aiAgreed = () => get(AI_CONSENT).then((said) => !!said && said.version === AI_CONSENT_VERSION);
  S.agreeAi = () => chrome.storage.local.set({ [AI_CONSENT]: answer(AI_CONSENT_VERSION) });
  S.helperAiAgreed = () => get(HELPER_CONSENT).then((said) => !!said && said.version === AI_CONSENT_VERSION);
  S.agreeHelperAi = () => chrome.storage.local.set({ [HELPER_CONSENT]: answer(AI_CONSENT_VERSION) });
  S.hideHelperAi = () => chrome.storage.local.remove(HELPER_CONSENT);

  // Resolves true (on) or false (off) and keeps the answer in value. Consent that cannot be read counts as not given.
  S.read = () => Promise.all([get(KEY), S.agreed()]).then(([stored, agreed]) => (S.value = agreed && stored !== false));

  S.write = (on) => chrome.storage.local.set({ [KEY]: on === true });

  // fn(on) runs each time the flag or the consent changes, in every tab, page and worker of the extension
  S.watch = function (fn) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && (KEY in changes || CONSENT in changes)) S.read().then(fn);
    });
  };

  S.ready = S.read();
})(self);
