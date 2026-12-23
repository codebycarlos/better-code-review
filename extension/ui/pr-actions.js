// The Actions button beside GitHub's top buttons, with the groups this release has. A group with no items is left out.
// build({ aiPending, reviewed }, { deleteAll(), runReview() })
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.prActions) return;

  function build(data, on) {
    const mine = data.aiPending
      ? [{ label: 'Delete all AI comments', count: data.aiPending, hint: 'Keeps the ones you edited. Asks first.', onSelect: () => on.deleteAll() }]
      : [];
    const menu = UI.menu.build({ label: 'Actions', footer: 'Anything with AI in its name uses your AI plan.', groups: [
      { title: 'Your pending comments', items: mine },
      { title: 'This pull request', items: [{ label: data.reviewed ? 'Run AI review again' : 'Run AI review', hint: 'Adds pending comments only you see', onSelect: () => on.runReview() }] }
    ] });
    return { root: menu.root, menu };
  }

  UI.prActions = { build };
})(self);
