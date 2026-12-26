// The line an extension page shows while the switch is off: the element with the id off-note, hidden while the switch is on.
// With data-consent on it, the line before the person has agreed is a different one, with a button to the consent page.
// With data-turn-on on it, the line has a button that switches the extension on.
(function () {
  'use strict';
  const note = document.getElementById('off-note') as HTMLElement;
  if (!note) return;
  const off: Node[] = [...note.childNodes];
  function ask() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'prrui-btn';
    button.textContent = 'Read and turn on';
    button.addEventListener('click', () => window.open('../consent/consent.html', '_blank', 'noopener'));
    return ['Better Code Review is not on yet. Read what it uses, then turn it on. ', button];
  }
  if (note.hasAttribute('data-turn-on')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'prrui-btn';
    button.textContent = 'Turn on';
    button.addEventListener('click', () => self.PRR_SWITCH.write(true));
    off.push(button);
  }
  const show = async (on: boolean) => {
    if (!on && note.hasAttribute('data-consent')) note.replaceChildren(...(await self.PRR_SWITCH.agreed() ? off : ask()));
    note.hidden = on;
  };
  self.PRR_SWITCH.watch(show);
  self.PRR_SWITCH.ready.then(show);
})();
