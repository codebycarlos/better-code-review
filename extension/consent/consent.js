// The consent page, opened once after install and from the popup. Nothing is read on GitHub until Agree.
(function () {
  'use strict';
  const S = self.PRR_SWITCH;
  const $ = (id) => document.getElementById(id);
  const done = () => { $('choice').hidden = true; $('done').hidden = false; };
  $('agree').addEventListener('click', () => Promise.resolve(S.agree()).then(() => S.write(true)).then(done));
  $('not-now').addEventListener('click', () => window.close());
  S.agreed().then((agreed) => { if (agreed) done(); });
})();
