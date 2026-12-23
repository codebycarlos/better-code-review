// Above the first file on Files changed, only while you have pending comments. It never says you must mark them.
// build({ statuses: [null | 'improve' | 'ready', ...] }, { next() })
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

  function build(data, on) {
    const statuses = data.statuses || [];
    if (!statuses.length) return null;
    const bar = el('div', { class: 'prr-segments' + (statuses.length > 40 ? ' prr-segments-many' : ''), 'aria-hidden': 'true' },
      ...statuses.map((s) => el('span', { class: 'prr-segment' + (s ? ' prr-segment-' + s : '') })));
    const next = el('button', { type: 'button', class: 'prr-button prr-button-small' }, 'Next comment');
    next.addEventListener('click', () => on.next());
    return { root: el('section', { class: 'prr-strip', 'aria-label': 'Your pending comments' }, bar, el('p', {}, words(statuses)), next) };
  }

  UI.progressStrip = { build, words };
})(self);
