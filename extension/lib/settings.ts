// The extension's own settings, in chrome.storage.local.
interface PrrSettingsValues {
  prompts: Record<string, string>; editor: string; link: string;
  hide_copilot: boolean;
}
type PrrTrack = 'files' | 'comments';
declare var PRR_SETTINGS: {
  KEY: string;
  DEFAULTS: Omit<PrrSettingsValues, 'prompts'>;
  read(): Promise<PrrSettingsValues>;
  write(changes: Partial<PrrSettingsValues>): Promise<void>;
  watch(fn: () => void): void;
  track(): Promise<PrrTrack | null>;
  setTrack(track: PrrTrack): Promise<void>;
};
(function (root: typeof globalThis) {
  'use strict';
  const KEY = 'prr.settings';

  // prompts: id -> your text. It holds strings only
  const strings = (held: unknown) => Object.fromEntries(Object.entries(held && typeof held === 'object' ? held : {}).filter(([, value]) => typeof value === 'string')) as Record<string, string>;

  // Prompts saved under the ids of earlier versions move to today's: the first changed one in each list wins.
  const EARLIER: [string, string[]][] = [['draft-reply', ['ai-reply', 'ai-replies', 'reply-one', 'reply-many']],
    ['reword', ['ai-improve', 'improve', 'mine-words-one', 'mine-words-many']], ['check', ['ai-addressed']], ['address', ['address-one', 'address-many']]];
  const DROPPED = ['ask-one', 'mine-one', 'mine-many', 'ai-voice', 'review-since'];
  function moved(prompts: Record<string, string>) {
    const out = Object.assign({}, prompts);
    for (const [id, from] of EARLIER) {
      const first = from.find((old) => old in out);
      if (first && !(id in out)) out[id] = out[first]!;
      from.forEach((old) => delete out[old]);
    }
    DROPPED.forEach((old) => delete out[old]);
    return out;
  }

  // true in a copy left behind by a reload: nothing is read or written, and nothing waiting on it goes on
  const gone = () => !!(root.PRR_SWITCH && root.PRR_SWITCH.gone && root.PRR_SWITCH.gone());

  function read() {
    if (gone()) return root.PRR_SWITCH.never<PrrSettingsValues>();
    return new Promise<PrrSettingsValues>((resolve) => {
      chrome.storage.local.get(KEY, (got) => {
        const held = ((got && got[KEY]) || {}) as Record<string, unknown>;
        const str = (value: unknown, other: string) => (typeof value === 'string' ? value : other);
        resolve({ prompts: moved(strings(held.prompts)), editor: str(held.editor, ''), link: str(held.link, ''),
          hide_copilot: held.hide_copilot !== false });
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

  const DEFAULTS = { editor: '', link: '', hide_copilot: true };

  root.PRR_SETTINGS = { KEY, DEFAULTS, read, write, watch, track, setTrack };
})(self);
