// Your pending comments, or every unresolved one, on Files changed: the strip above the first file, and the thin row under GitHub's sticky bar.
// build({ set: 'pending' | 'unresolved', statuses: [null | 'improve' | 'ready', ...], at, other, outdated, outdatedHref, compact },
//   { move(step), here(), swap() }) -> { root, update(the same fields) }. `other` counts the set the swap button goes to (0: no button),
// `outdated` the unresolved threads the buttons skip.
// update() changes the words and segments in place, so a focused button stays focused.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.progressStrip) return;
  const { el, plural } = UI.kit;

  function words(statuses) {
    const total = statuses.length;
    const improve = statuses.filter((s) => s === 'improve').length;
    const ready = statuses.filter((s) => s === 'ready').length;
    if (!improve && !ready) return plural(total, 'pending comment', 'pending comments');
    return (improve + ready) + ' of ' + total + ' marked. ' + improve + ' to improve, ' + ready + ' ready.';
  }

  // too many comments for segments to be seen: one line filled by share
  const MANY = 24;

  function segments(box, data, line) {
    const { statuses, at } = data;
    const one = line || statuses.length > MANY;
    box.className = 'prr-segments' + (one ? ' prr-segments-line' : '');
    const count = (status) => statuses.filter((s) => s === status).length;
    const shares = one ? [['improve', count('improve')], ['ready', count('ready')]] : [];
    if (one) shares.push(['', statuses.length - shares[0][1] - shares[1][1]]);
    const n = one ? shares.length + (at < 0 ? 0 : 1) : statuses.length;
    while (box.children.length > n) box.lastChild.remove();
    while (box.children.length < n) box.append(el('span'));
    Array.from(box.children).forEach((part, i) => {
      const mark = one && i === shares.length;
      const status = one ? (mark ? '' : shares[i][0]) : statuses[i];
      part.className = mark ? 'prr-segment-mark' : (one ? 'prr-fill' : 'prr-segment' + (i === at ? ' prr-segment-at' : '')) + (status ? ' prr-segment-' + status : '');
      part.style.flexGrow = one && !mark ? String(shares[i][1]) : '';
      part.style.left = mark ? 'calc((100% - 4px) * ' + (statuses.length > 1 ? at / (statuses.length - 1) : 0) + ')' : '';
    });
  }

  const NAMES = { pending: 'Your pending comments', unresolved: 'Unresolved comments' };
  const comment = (n) => (n === 1 ? 'comment' : 'comments');

  function swapper(on) {
    const button = el('button', { type: 'button', class: 'prr-button prr-button-small prr-button-quiet prr-strip-swap' });
    button.addEventListener('click', () => on.swap());
    return button;
  }
  // "Show" is its own part: the row under the bar drops it where it is narrow
  function offer(button, now) {
    button.hidden = !now.other;
    const what = now.other + (now.set === 'unresolved' ? ' pending' : ' unresolved');
    button.replaceChildren(...(now.other ? [el('span', { class: 'prr-swap-verb' }, 'Show '), what] : []));
    if (now.other) button.setAttribute('aria-label', 'Show ' + what);
  }

  function build(data, on) {
    if (!data.statuses || (!data.statuses.length && !data.outdated)) return null;
    const step = (name, label, by) => {
      const [verb, noun] = label.split(' ');
      const button = el('button', { type: 'button', class: 'prr-button prr-button-small ' + name, 'aria-label': label }, verb, el('span', { class: 'prr-step-noun' }, ' ' + noun));
      button.addEventListener('click', () => on.move(by));
      return button;
    };
    const swap = swapper(on);
    if (data.compact) {
      const number = el('span'), kind = el('span', { class: 'prr-nav-kind' }), noun = el('span', { class: 'prr-nav-noun' });
      const count = el('button', { type: 'button', class: 'prr-nav-count' }, number, kind, noun);
      count.addEventListener('click', () => on.here());
      const made = el('div', { class: 'prr-nav', role: 'group' }, count, swap,
        el('span', { class: 'prr-strip-buttons' }, step('prr-nav-previous', 'Previous comment', -1), step('prr-nav-next', 'Next comment', 1)));
      const update = (now) => {
        const total = now.statuses.length, set = now.set || 'pending';
        made.setAttribute('aria-label', NAMES[set]);
        number.textContent = now.at < 0 ? String(total) : (now.at + 1) + ' of ' + total;
        kind.textContent = ' ' + set;
        noun.textContent = ' ' + comment(total);
        made.classList.toggle('prr-nav-swapping', !!now.other);
        // the name starts with the words on screen, so saying them presses it
        count.setAttribute('aria-label', number.textContent + ' ' + set + ' ' + comment(total) + (now.at < 0 ? '. Go to the first.' : '. Go to this one.'));
        offer(swap, now);
      };
      update(data);
      return { root: made, update };
    }
    const bar = el('div', { 'aria-hidden': 'true' });
    const said = el('p');
    const older = el('span', { class: 'prr-strip-outdated' });
    const first = el('a', { class: 'prr-strip-first' }, 'See the first outdated');
    const buttons = el('span', { class: 'prr-strip-buttons' }, step('prr-strip-previous', 'Previous comment', -1), step('prr-strip-next', 'Next comment', 1));
    const made = el('section', { class: 'prr-strip' }, bar, said, older, first, swap, buttons);
    const update = (now) => {
      const total = now.statuses.length, set = now.set || 'pending', outdated = now.outdated || 0;
      made.setAttribute('aria-label', NAMES[set]);
      const unresolved = set === 'unresolved';
      bar.hidden = unresolved;
      if (!unresolved) { segments(bar, now, false); said.textContent = words(now.statuses); }
      else if (!total) said.textContent = plural(outdated, 'unresolved comment', 'unresolved comments') + ', all outdated.';
      else said.textContent = (now.at < 0 ? '' : (now.at + 1) + ' of ') + total + ' unresolved ' + comment(total);
      older.hidden = !(outdated && total);
      older.textContent = older.hidden ? '' : outdated + (outdated === 1 ? ' more is outdated.' : ' more are outdated.');
      first.hidden = !outdated;
      if (outdated) first.href = now.outdatedHref || '#';
      buttons.hidden = !total;
      offer(swap, now);
    };
    update(data);
    return { root: made, update };
  }

  UI.progressStrip = { build, words };
})(self);
