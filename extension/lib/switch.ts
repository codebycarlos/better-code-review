// What the person has agreed to. Nothing is on until they agree on the consent page; turning the extension off is Chrome's job.
// The service worker, the content scripts (at document_start, so the flag is usually read before they draw) and the extension's own pages load this file.
interface PrrConsent { version: number; at: string }
interface PrrSwitch {
  log(event: string, detail?: unknown): void;
  value: boolean | null;
  agreed(): Promise<boolean>;
  agree(): Promise<void>;
  aiAgreed(): Promise<boolean>;
  agreeAi(): Promise<void>;
  read(): Promise<boolean>;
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
  // raise a version when what is read or sent changes, so the person is asked again
  const CONSENT = 'prr.consent', CONSENT_VERSION = 1;
  const AI_CONSENT = 'prr.consent.ai', AI_CONSENT_VERSION = 2;
  const S = (root.PRR_SWITCH = { value: null } as PrrSwitch);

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
  // One line per thing done, in the console and in the helper's extension.log. Names, ids and outcomes only: never comment text.
  S.log = (event: string, detail?: unknown) => {
    const line = (event + (detail === undefined ? '' : ' ' + JSON.stringify(detail))).slice(0, 600);
    console.info('[bcr]', line);
    if (!root.document || S.gone()) return;
    try { void Promise.resolve(chrome.runtime.sendMessage({ v: (root as any).PRR_CONTRACT?.version, type: 'log', line })).catch(() => {}); } catch (e) { /* the console has it */ }
  };
  if (root.document) {
    const ours = (text: unknown) => String(text || '').includes('-extension://');
    (root as any).addEventListener?.('error', (e: ErrorEvent) => { if (ours(e.filename)) S.log('error', { message: e.message, at: e.filename.split('/').pop() + ':' + e.lineno }); });
    (root as any).addEventListener?.('unhandledrejection', (e: PromiseRejectionEvent) => { if (ours(e.reason?.stack)) S.log('unhandled', { message: String(e.reason?.message || e.reason) }); });
    (root.document as Document).addEventListener?.('click', (e: Event) => {
      const hit = e.composedPath().find((n) => n instanceof Element && (n.hasAttribute('data-act') || n.hasAttribute('data-item'))) as Element | undefined;
      if (hit) S.log('click', { on: hit.getAttribute('data-item') || hit.getAttribute('data-act'), off: hit.getAttribute('aria-disabled') === 'true' || undefined });
    }, true);
  }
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

  // Resolves true once the person has agreed, and keeps the answer in value. Consent that cannot be read counts as not given.
  S.read = () => S.agreed().then((agreed) => (S.value = agreed));

  // fn(on) runs each time the flag or the consent changes, in every tab, page and worker of the extension
  S.watch = function (fn: (on: boolean) => void) {
    if (S.gone()) return;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && CONSENT in changes) S.read().then(fn);
    });
  };

  S.ready = S.read();
})(self);
