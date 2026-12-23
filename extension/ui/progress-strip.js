// Your pending comments on Files changed: the strip above the first file, and its short form for GitHub's sticky bar.
// build({ statuses: [null | 'improve' | 'ready', ...], at, compact }, { move(step), here() }) -> { root, update({ statuses, at }) }
// update() changes the words and segments in place, so a focused button stays focused.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.progressStrip) return;
  const { el, icon, plural } = UI.kit;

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

  function arrow(label, name, on) {
    const button = el('button', { type: 'button', class: 'prr-button prr-button-small prr-nav-arrow', 'aria-label': label, title: label }, icon(name));
    button.addEventListener('click', on);
    return button;
  }

  function build(data, on) {
    if (!data.statuses || !data.statuses.length) return null;
    const compact = !!data.compact;
    const bar = el('div', compact ? { role: 'img' } : { 'aria-hidden': 'true' });
    if (compact) {
      // how much room the bar has, 0 the most: from 1 a short line, from 3 short words
      let level = 0, held = data;
      const count = el('button', { type: 'button', class: 'prr-nav-count' });
      count.addEventListener('click', () => on.here());
      const made = el('div', { class: 'prr-nav', role: 'group', 'aria-label': 'Your pending comments' }, bar, count,
        el('span', { class: 'prr-nav-arrows' }, arrow('Previous comment', 'up', () => on.move(-1)), arrow('Next comment', 'down', () => on.move(1))));
      const update = (now) => {
        held = now;
        made.dataset.level = level;
        segments(bar, now, level > 0);
        const total = now.statuses.length;
        const text = now.at < 0 ? plural(total, 'comment', 'comments') : (now.at + 1) + ' of ' + total;
        const short = now.at < 0 ? String(total) : (now.at + 1) + '/' + total;
        count.textContent = level > 2 ? short : text;
        count.style.setProperty('--digits', 2 * String(total).length);
        count.setAttribute('aria-label', now.at < 0 ? 'Go to the first of ' + text : 'Go to comment ' + text);
        bar.title = words(now.statuses);
        bar.setAttribute('aria-label', bar.title);
      };
      update(data);
      return { root: made, update, level: (to) => { level = to; update(held); } };
    }
    const said = el('p');
    const previous = el('button', { type: 'button', class: 'prr-button prr-button-small prr-strip-previous' }, 'Previous comment');
    previous.addEventListener('click', () => on.move(-1));
    const next = el('button', { type: 'button', class: 'prr-button prr-button-small' }, 'Next comment');
    next.addEventListener('click', () => on.move(1));
    const update = (now) => { segments(bar, now, false); said.textContent = words(now.statuses); };
    update(data);
    return { root: el('section', { class: 'prr-strip', 'aria-label': 'Your pending comments' }, bar, said, el('span', { class: 'prr-strip-buttons' }, previous, next)), update };
  }

  UI.progressStrip = { build, words };
})(self);
