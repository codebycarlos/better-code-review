// ui/addressed.js: the words and tones for what GitHub shows has happened to one of your own review comments
// The helper's `addressed` request decides each state from facts only and never says a comment was fixed
// The content chip (content/addressed.js) reads TONES and REASONS from here
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const TONES = {
    Resolved: 'success',
    Outdated: 'secondary',
    'Code changed nearby': 'accent',
    Replied: 'secondary',
    'No change': 'attention',
    'Not known': 'secondary'
  };
  const REASONS = {
    Resolved: 'The thread is marked resolved on GitHub.',
    Outdated: 'GitHub no longer shows this comment on the diff.',
    'Code changed nearby': 'The lines at or near this comment differ in the newest commit. This does not say the comment was fixed.',
    Replied: 'Someone replied after this comment.',
    'No change': 'The lines are the same and nobody replied.',
    'Not known': 'GitHub could not say whether the lines changed.'
  };
  const tone = (state) => TONES[state] ?? 'secondary';

  UI.addressed = { TONES, tone, REASONS };
})(self);
