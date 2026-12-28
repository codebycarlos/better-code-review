// The extension's own settings, in chrome.storage.local.
interface PrrSettingsValues {
  prompts: Record<string, string>; editor: string; link: string; folders: Record<string, string>; sounds_like: string;
  improve: boolean; ask: boolean; draft_reply: boolean; check_ai: boolean;
  hide_copilot: boolean; codespace_menu: boolean;
}
type PrrTrack = 'files' | 'comments';
declare var PRR_SETTINGS: {
  KEY: string;
  DEFAULTS: Omit<PrrSettingsValues, 'folders' | 'prompts'>;
  read(): Promise<PrrSettingsValues>;
  write(changes: Partial<PrrSettingsValues>): Promise<void>;
  watch(fn: () => void): void;
  conventionShut(): Promise<boolean>;
  foldConvention(shut: unknown): Promise<void>;
  track(): Promise<PrrTrack | null>;
  setTrack(track: PrrTrack): Promise<void>;
};
(function (root: typeof globalThis) {
  'use strict';
  const KEY = 'prr.settings';

  // folders: 'owner/repo' in lower case -> the folder of your copy of it. prompts: id -> your text. Both hold strings only
  const strings = (held: unknown) => Object.fromEntries(Object.entries(held && typeof held === 'object' ? held : {}).filter(([, value]) => typeof value === 'string')) as Record<string, string>;

  // true in a copy left behind by a reload: nothing is read or written, and nothing waiting on it goes on
  const gone = () => !!(root.PRR_SWITCH && root.PRR_SWITCH.gone && root.PRR_SWITCH.gone());

  function read() {
    if (gone()) return root.PRR_SWITCH.never<PrrSettingsValues>();
    return new Promise<PrrSettingsValues>((resolve) => {
      chrome.storage.local.get(KEY, (got) => {
        const held = ((got && got[KEY]) || {}) as Record<string, unknown>;
        const str = (value: unknown, other: string) => (typeof value === 'string' ? value : other);
        resolve({ prompts: strings(held.prompts), editor: str(held.editor, ''), link: str(held.link, ''), folders: strings(held.folders),
          sounds_like: str(held.sounds_like, ''), improve: held.improve !== false, ask: held.ask !== false,
          draft_reply: held.draft_reply !== false, check_ai: held.check_ai !== false,
          hide_copilot: held.hide_copilot !== false, codespace_menu: held.codespace_menu !== false });
      });
    });
  }

  // Only what was chosen is held, so an import can tell a preference that was set from a default.
  // one write at a time: two quick ticks would otherwise each save over the other
  let writing: Promise<void> = Promise.resolve();
  function write(changes: Partial<PrrSettingsValues>) {
    if (gone()) return root.PRR_SWITCH.never<void>();
    const done = writing.then(() => save(changes));
    writing = done.catch(() => {});
    return done;
  }
  function save(changes: Partial<PrrSettingsValues>) {
    return new Promise<void>((resolve, reject) => {
      chrome.storage.local.get(KEY, (got) => {
        const held = Object.assign({}, got && got[KEY], changes);
        chrome.storage.local.set({ [KEY]: held }, () => {
          const err = chrome.runtime.lastError;
          if (err) reject(new Error(err.message)); else resolve();
        });
      });
    });
  }

  // fn() runs each time the settings change, in every tab
  function watch(fn: () => void) {
    if (gone()) return;
    chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && KEY in changes) fn(); });
  }

  // Whether you last shut a convention box under a comment: the next ones are drawn the same way
  const SHUT = 'prr.convention.shut';
  async function conventionShut() {
    if (gone()) return false;
    try { return (await chrome.storage.local.get(SHUT))[SHUT] === true; } catch (e) { return false; }
  }
  async function foldConvention(shut: unknown) {
    if (gone()) return ;
    try { await chrome.storage.local.set({ [SHUT]: !!shut }); } catch (e) { /* kept for this page only */ }
  }

  // What the bar tracks, as you last chose it on any pull request, or null before you have
  const TRACK = 'prr.track';
  async function track(): Promise<PrrTrack | null> {
    if (gone()) return null;
    try {
      const held = (await chrome.storage.local.get(TRACK))[TRACK];
      return held === 'files' || held === 'comments' ? held : null;
    } catch (e) { return null; }
  }
  async function setTrack(track: PrrTrack) {
    if (gone()) return;
    try { await chrome.storage.local.set({ [TRACK]: track }); } catch (e) { /* kept for this page only */ }
  }

  const DEFAULTS = { editor: '', link: '', sounds_like: '', improve: true, ask: true, draft_reply: true, check_ai: true, hide_copilot: true, codespace_menu: true };

  root.PRR_SETTINGS = { KEY, DEFAULTS, read, write, watch, conventionShut, foldConvention, track, setTrack };
})(self);
