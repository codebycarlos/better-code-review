// The line an extension page shows while the switch is off: the element with the id off-note, hidden while the switch is on.
(function () {
  'use strict';
  const note = document.getElementById('off-note');
  if (!note) return;
  const show = (on) => { note.hidden = on; };
  self.PRR_SWITCH.watch(show);
  self.PRR_SWITCH.ready.then(show);
})();
