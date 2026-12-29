// The consent page, opened once after install and from the side panel. Nothing is read on GitHub until Agree.
(function () {
  'use strict';
  const S = self.PRR_SWITCH;
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  // focus: true after a press here, so that the new heading is read out
  const done = (focus: boolean) => {
    $('not-now').hidden = $('agree').hidden = true;
    $('done').hidden = false;
    document.title = $('title').textContent = 'Better Code Review is on';
    if (focus) $('title').focus();
  };
  $('agree').addEventListener('click', () => Promise.resolve(S.agree()).then(() => done(true)).then(() => chrome.tabs.create({ url: chrome.runtime.getURL('tour/tour.html') })));
  if (/Mac/.test(navigator.platform)) $('shortcut').textContent = 'Option+Shift+R';
  $('not-now').addEventListener('click', () => window.close());
  S.agreed().then((agreed: boolean) => { if (agreed) done(false); });
})();
