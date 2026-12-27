// The consent page, opened once after install and from the side panel. Nothing is read on GitHub until Agree.
(function () {
  'use strict';
  const S = self.PRR_SWITCH;
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  // focus: true after a press here, so that the new heading is read out
  const done = (focus: boolean) => {
    $('not-now').hidden = $('agree').hidden = true;
    $('done').hidden = false;
    // agreed earlier and switched off since: the heading must not say it is on, and the way back is here
    return S.read().then((on: boolean) => {
      document.title = $('title').textContent = 'Better Code Review is ' + (on ? 'on' : 'off');
      $('turn-on-row').hidden = on;
      $('next').hidden = !on;
      if (focus) $('title').focus();
    });
  };
  $('agree').addEventListener('click', () => Promise.resolve(chrome.storage.local.set({ 'prr.tour': 'due' })).then(() => S.agree()).then(() => S.write(true)).then(() => done(true)));
  $('turn-on').addEventListener('click', () => Promise.resolve(S.write(true)).then(() => done(true)));
  if (/Mac/.test(navigator.platform)) $('shortcut').textContent = 'Option+Shift+R';
  $('open-preferences').addEventListener('click', () => chrome.runtime.openOptionsPage());
  $('not-now').addEventListener('click', () => window.close());
  S.agreed().then((agreed: boolean) => { if (agreed) done(false); });
})();
