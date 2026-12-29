// The line an extension page shows before the person has agreed: the element with the id off-note, with a button to the consent page.
(function () {
  'use strict';
  const note = document.getElementById('off-note') as HTMLElement;
  if (!note) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'prrui-btn';
  button.textContent = 'Read and turn on';
  button.addEventListener('click', () => window.open('../consent/consent.html', '_blank', 'noopener'));
  note.replaceChildren('Better Code Review is not on yet. Read what it uses, then turn it on. ', button);
  const show = (on: boolean) => {
    note.hidden = on;
  };
  self.PRR_SWITCH.watch(show);
  self.PRR_SWITCH.ready.then(show);
})();
