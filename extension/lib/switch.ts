// The on/off switch and what the person has agreed to. Nothing is on until they agree on the consent page; after that it is on unless switched off.
// The service worker, the content scripts (at document_start, so the flag is usually read before they draw) and the extension's own pages load this file.
interface PrrConsent { version: number; at: string }
interface PrrSwitch {
  KEY: string;
  value: boolean | null;
  agreed(): Promise<boolean>;
  agree(): Promise<void>;
  aiAgreed(): Promise<boolean>;
  agreeAi(): Promise<void>;
  helperAiAgreed(): Promise<boolean>;
  agreeHelperAi(): Promise<void>;
  hideHelperAi(): Promise<void>;
  read(): Promise<boolean>;
  write(on: boolean): Promise<void>;
  watch(fn: (on: boolean) => void): void;
  ready: Promise<boolean>;
  gone(): boolean;
  onGone(fn: () => void): void;
  never<T>(): Promise<T>;
  send(message: object): Promise<any>;
}
declare var PRR_SWITCH: PrrSwitch;
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_SWITCH) return;
  const KEY = 'prr.enabled';
  // raise a version when what is read or sent changes, so the person is asked again
  const CONSENT = 'prr.consent', CONSENT_VERSION = 1;
  const AI_CONSENT = 'prr.consent.ai', AI_CONSENT_VERSION = 1;
  // the helper's own command is agreed to apart from Your AI, so Disconnect there does not leave it behind
  const HELPER_CONSENT = 'prr.consent.helperAi';
  const S = (root.PRR_SWITCH = { KEY, value: null } as PrrSwitch);

  // An extension that is reloaded or reinstalled leaves this copy running in open tabs, with every chrome.* call failing.
  // gone() tells, and runs what onGone() was given once, so the old copy can go quiet.
  const hadId = !!(root.chrome && chrome.runtime && chrome.runtime.id);
  const leaving: (() => void)[] = [];
  let left = false;
  S.gone = () => {
    if (left) return true;
    try {
      if (hadId && !chrome.runtime.id) left = true;
      else if (chrome.runtime.getManifest) chrome.runtime.getManifest();
    } catch (e) { left = true; }
    if (left) leaving.splice(0).forEach((fn) => fn());
    return left;
  };
  S.onGone = (fn: () => void) => { leaving.push(fn); };
  // for a call this copy can no longer make: whoever waits for it stops there, with nothing to catch
  S.never = <T>() => new Promise<T>(() => {});
  S.send = async (message: object) => {
    if (S.gone()) return S.never();
    try { return await chrome.runtime.sendMessage(message); } catch (e) { if (S.gone()) return S.never(); throw e; }
  };

  const get = (key: string) => new Promise<PrrConsent | boolean | undefined>((resolve) => {
    try {
      if (S.gone()) return resolve(undefined);
      chrome.storage.local.get(key, (got) => resolve(chrome.runtime.lastError ? undefined : ((got || {}) as Record<string, PrrConsent | boolean | undefined>)[key]));
    } catch (e) { resolve(undefined); }
  });
  const answer = (version: number) => ({ version, at: new Date().toISOString() });

  S.agreed = () => get(CONSENT).then((said) => !!said && (said as PrrConsent).version === CONSENT_VERSION);
  S.agree = () => chrome.storage.local.set({ [CONSENT]: answer(CONSENT_VERSION) });
  S.aiAgreed = () => get(AI_CONSENT).then((said) => !!said && (said as PrrConsent).version === AI_CONSENT_VERSION);
  S.agreeAi = () => chrome.storage.local.set({ [AI_CONSENT]: answer(AI_CONSENT_VERSION) });
  S.helperAiAgreed = () => get(HELPER_CONSENT).then((said) => !!said && (said as PrrConsent).version === AI_CONSENT_VERSION);
  S.agreeHelperAi = () => chrome.storage.local.set({ [HELPER_CONSENT]: answer(AI_CONSENT_VERSION) });
  S.hideHelperAi = () => chrome.storage.local.remove(HELPER_CONSENT);

  // Resolves true (on) or false (off) and keeps the answer in value. Consent that cannot be read counts as not given.
  S.read = () => Promise.all([get(KEY), S.agreed()]).then(([stored, agreed]) => (S.value = agreed && stored !== false));

  S.write = (on: boolean) => chrome.storage.local.set({ [KEY]: on === true });

  // fn(on) runs each time the flag or the consent changes, in every tab, page and worker of the extension
  S.watch = function (fn: (on: boolean) => void) {
    if (S.gone()) return;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && (KEY in changes || CONSENT in changes)) S.read().then(fn);
    });
  };

  S.ready = S.read();
})(self);
