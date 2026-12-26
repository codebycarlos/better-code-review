// Your pending comments, or every unresolved one, on Files changed: the strip above the first file, and the thin row under GitHub's sticky bar.
// build({ set: 'pending' | 'unresolved', statuses: [null | 'improve' | 'ready', ...], at, counts: { pending, unresolved }, outdated,
//   outdatedHref, compact }, { move(step), here(), swap(), go() }) -> { root, update(the same fields) }. The switch shows when both
// counts are above 0; `outdated` counts the unresolved threads the buttons skip.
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
    return (improve + ready) + ' of ' + total + ' pending marked. ' + improve + ' to improve, ' + ready + ' ready.';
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
  const SETS = [
    { set: 'pending', long: 'Your unsent comments', short: 'Unsent', help: 'Hidden from others until you submit your review.' },
    { set: 'unresolved', long: 'Open conversations', short: 'Open', help: 'Posted conversations that nobody has resolved yet.' }
  ];

  // The two-part switch: which set Previous and Next step through. The row under the bar shows the short names where it is narrow.
  function switcher(on) {
    let current = 'pending';
    const parts = SETS.map((s) => {
      const count = el('span', { class: 'prr-count' });
      const button = el('button', { type: 'button', class: 'prr-button prr-button-small prr-strip-swap', 'data-set': s.set, title: s.help },
        el('span', { class: 'prr-switch-long' }, s.long), el('span', { class: 'prr-switch-short' }, s.short), count);
      button.addEventListener('click', () => { if (s.set !== current) on.swap(); });
      return { button, count, s };
    });
    const node = el('span', { class: 'prr-strip-switch', role: 'group', 'aria-label': 'Step through' },
      el('span', { class: 'prr-switch-word' }, 'Step through:'), el('span', { class: 'prr-switch-parts' }, ...parts.map((p) => p.button)));
    const update = (now) => {
      current = now.set || 'pending';
      const counts = now.counts || {};
      node.hidden = !(counts.pending && counts.unresolved);
      parts.forEach(({ button, count, s }) => {
        const n = counts[s.set] || 0;
        count.textContent = String(n);
        button.setAttribute('aria-pressed', String(s.set === current));
        button.setAttribute('aria-label', s.long + ', ' + n);
      });
    };
    return { node, update, help: () => SETS.find((s) => s.set === current).help };
  }

  function build(data, on) {
    if (!data.statuses || (!data.statuses.length && !data.outdated)) return null;
    const step = (name, label, by) => {
      const [verb, noun] = label.split(' ');
      // one span, so the button's own gap does not come between the two words
      const button = el('button', { type: 'button', class: 'prr-button prr-button-small ' + name, 'aria-label': label },
        el('span', {}, verb, el('span', { class: 'prr-step-noun' }, ' ' + noun)));
      button.addEventListener('click', () => on.move(by));
      return button;
    };
    const goTo = el('button', { type: 'button', class: 'prr-button prr-button-small prr-button-quiet prr-strip-go', 'aria-label': 'Go to comment' },
      el('span', {}, 'Go to', el('span', { class: 'prr-step-noun' }, ' comment')));
    goTo.addEventListener('click', () => on.go());
    const chosen = switcher(on);
    if (data.compact) {
      const number = el('span'), kind = el('span', { class: 'prr-nav-kind' }), noun = el('span', { class: 'prr-nav-noun' });
      const count = el('button', { type: 'button', class: 'prr-nav-count' }, number, kind, noun);
      count.addEventListener('click', () => on.here());
      const previous = step('prr-nav-previous', 'Previous comment', -1);
      const made = el('div', { class: 'prr-nav', role: 'group' }, count,
        el('span', { class: 'prr-strip-end' }, goTo, chosen.node, el('span', { class: 'prr-strip-buttons' }, previous, step('prr-nav-next', 'Next comment', 1))));
      const update = (now) => {
        const total = now.statuses.length, set = now.set || 'pending';
        made.setAttribute('aria-label', NAMES[set]);
        number.textContent = now.at < 0 ? String(total) : (now.at + 1) + ' of ' + total;
        kind.textContent = ' ' + set;
        noun.textContent = ' ' + comment(total);
        // the name starts with the words on screen, so saying them presses it
        count.setAttribute('aria-label', number.textContent + ' ' + set + ' ' + comment(total) + (now.at < 0 ? '. Go to the first.' : '. Go to this one.'));
        goTo.hidden = now.at < 0;
        previous.hidden = total < 2;
        chosen.update(now);
      };
      update(data);
      return { root: made, update };
    }
    const bar = el('div', { 'aria-hidden': 'true' });
    const said = el('p');
    const older = el('span', { class: 'prr-strip-outdated' });
    const first = el('a', { class: 'prr-strip-first' }, 'See the first outdated');
    const previous = step('prr-strip-previous', 'Previous comment', -1);
    const buttons = el('span', { class: 'prr-strip-buttons' }, previous, step('prr-strip-next', 'Next comment', 1));
    const help = el('p', { class: 'prr-strip-help prr-muted' });
    const made = el('section', { class: 'prr-strip' }, bar, said, older, first, el('span', { class: 'prr-strip-end' }, goTo, chosen.node, buttons), help);
    const update = (now) => {
      const total = now.statuses.length, set = now.set || 'pending', outdated = now.outdated || 0;
      made.setAttribute('aria-label', NAMES[set]);
      const unresolved = set === 'unresolved';
      bar.hidden = unresolved;
      const place = now.at < 0 ? '' : (now.at + 1) + ' of ' + total;
      if (!unresolved) {
        segments(bar, now, false);
        const all = words(now.statuses);
        const marked = now.statuses.some((s) => s === 'improve' || s === 'ready');
        said.textContent = !place ? all : marked ? 'Comment ' + place + '. ' + all : place + ' pending ' + comment(total);
      } else if (!total) said.textContent = plural(outdated, 'unresolved comment', 'unresolved comments') + ', all outdated.';
      else said.textContent = (place || total) + ' unresolved ' + comment(total);
      older.hidden = !(outdated && total);
      older.textContent = older.hidden ? '' : outdated + (outdated === 1 ? ' more is outdated.' : ' more are outdated.');
      first.hidden = !outdated;
      if (outdated) first.href = now.outdatedHref || '#';
      buttons.hidden = !total;
      previous.hidden = total < 2;
      goTo.hidden = now.at < 0;
      chosen.update(now);
      help.hidden = chosen.node.hidden;
      help.textContent = chosen.help();
    };
    update(data);
    return { root: made, update };
  }

  UI.progressStrip = { build, words };
})(self);
