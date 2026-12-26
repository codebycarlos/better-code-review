// The consent page, opened once after install and from the popup. Nothing is read on GitHub until Agree.
(function () {
  'use strict';
  const S = self.PRR_SWITCH;
  const $ = (id) => document.getElementById(id);
  const done = () => {
    $('choice').hidden = true;
    $('done').hidden = false;
    // agreed earlier and switched off since: the heading must not say it is on
    S.read().then((on) => { document.title = $('title').textContent = 'Better Code Review is ' + (on ? 'on' : 'off'); });
  };
  $('agree').addEventListener('click', () => Promise.resolve(S.agree()).then(() => S.write(true)).then(done));
  $('not-now').addEventListener('click', () => window.close());
  S.agreed().then((agreed) => { if (agreed) done(); });
})();
