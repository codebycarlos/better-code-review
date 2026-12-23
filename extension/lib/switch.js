// The on/off switch: one flag in the extension's local storage, on unless it was switched off.
// The service worker, the content scripts (at document_start, so the flag is usually read before they draw) and the extension's own pages load this file.
(function (root) {
  'use strict';
  if (root.PRR_SWITCH) return;
  const KEY = 'prr.enabled';
  const isOn = (stored) => stored !== false;
  const S = (root.PRR_SWITCH = { KEY, value: null });

  // Resolves true (on) or false (off) and keeps the answer in value; a flag that cannot be read counts as on, the default
  S.read = function () {
    return new Promise((resolve) => {
      const done = (on) => { S.value = on; resolve(on); };
      try {
        chrome.storage.local.get(KEY, (got) => done(chrome.runtime.lastError ? true : isOn((got || {})[KEY])));
      } catch (e) { done(true); }
    });
  };

  S.write = (on) => chrome.storage.local.set({ [KEY]: on === true });

  // fn(on) runs each time the flag changes, in every tab, page and worker of the extension
  S.watch = function (fn) {
    chrome.storage.onChanged.addListener((changes, area) => {
      const ours = area === 'local' ? KEY in changes : false;
      if (!ours) return;
      S.value = isOn(changes[KEY].newValue);
      fn(S.value);
    });
  };

  S.ready = S.read();
})(self);
