// The Actions button beside GitHub's top buttons, with the groups this release has. A group with no items is left out.
// build({ aiPending, reviewed, improve, drafts, checks, newCommits: { count, forced } }, { deleteAll(), runReview(), improve(),
//   draftAll(), checkAll(), reviewNew(), walkthrough() }); `walkthrough` is null or { state, since }
// `improve` is how many comments are marked Improve, or null to leave the row out.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.prActions) return;

  const improveWords = (n) => 'Improve ' + UI.kit.plural(n, 'comment', 'comments') + ' with AI';

  const draftWords = (n) => 'Draft ' + UI.kit.plural(n, 'reply', 'replies') + ' with AI';
  const CHECK = 'Check with AI what was addressed';
  const FORCED = 'The history changed, so this reviews the whole pull request.';

  function walkthroughItem(offer, onSelect) {
    const since = offer.since > 0 ? UI.kit.plural(offer.since, 'new commit', 'new commits') + ' since it was made' : 'Made before the latest commits';
    const [label, hint] = {
      none: ['Create walkthrough with AI', 'Explains the changes for you.'],
      waiting: ['Go to walkthrough', 'AI is writing it'],
      failed: ['Go to walkthrough', 'It could not be made'],
      done: ['Go to walkthrough', 'Under the description'],
      stale: ['Update walkthrough with AI', since]
    }[offer.state];
    return { label, hint, onSelect };
  }

  function build(data, on) {
    const mine = [];
    if (data.improve != null) {
      mine.push(data.improve
        ? { label: improveWords(data.improve), hint: 'Suggests wording for each one you marked Improve', onSelect: () => on.improve() }
        : { label: 'Improve comments with AI', hint: 'Set a comment to Improve first', disabled: true });
    }
    if (data.aiPending) mine.push({ label: 'Delete all AI comments', count: data.aiPending, hint: 'Keeps the ones you edited. Asks first.', onSelect: () => on.deleteAll() });
    const menu = UI.menu.build({ label: 'Actions', footer: 'Anything with AI in its name uses your AI plan.', groups: [
      { title: 'Your pending comments', items: mine },
      { title: 'Comments waiting for you', items: data.drafts ? [{ label: draftWords(data.drafts), hint: 'You check and send each one', onSelect: () => on.draftAll() }] : [] },
      { title: 'Your submitted comments', items: data.checks ? [{ label: CHECK, count: data.checks, hint: 'Reads the new commits. Posts nothing.', onSelect: () => on.checkAll() }] : [] },
      { title: 'This pull request', items: (data.canRun === false ? [] : [{ label: data.reviewed ? 'Run AI review again' : 'Run AI review', hint: 'Adds pending comments for you to check', onSelect: () => on.runReview() }].concat(data.newCommits
        ? [{ label: 'Review new commits with AI', hint: data.newCommits.forced ? FORCED : UI.kit.plural(data.newCommits.count, 'commit', 'commits') + ' since your review. Adds pending comments.', onSelect: () => on.reviewNew() }] : []))
        .concat(data.walkthrough ? [walkthroughItem(data.walkthrough, () => on.walkthrough())] : []) }
    ] });
    return { root: menu.root, menu };
  }

  UI.prActions = { build, improveWords, draftWords, CHECK, FORCED };
})(self);
