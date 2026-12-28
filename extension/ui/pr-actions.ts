// The Review tools button beside GitHub's top buttons, with the groups this release has. A group with no items is left out.
// build({ aiPending, improve, drafts, checks, newCommits: { count, forced } }, { deleteAll(), runReview(), improve(),
//   draftAll(), checkAll(), reviewNew(), preferences() })
// `improve` is how many comments are marked Needs work (stored as `improve`), or null to leave the row out.
interface PrrActionsData {
  unsent?: number | null;
  improve?: number | null;
  notReady?: '' | 'off' | 'unconnected' | null;
  codespace?: boolean;
  aiPending?: number | null;
  state?: string | null;
  running?: unknown;
  drafts?: number | null;
  checks?: number | null;
  canRun?: boolean;
  newCommits?: { count: number; forced?: boolean } | null;
  // the comments the bar can track, when there is a choice
  sets?: { set: PrrTrackSet; label: string; count: number; selected: boolean }[];
}
interface PrrActionsOn {
  finish(): void;
  improve(): void;
  deleteAll(): void;
  runReview(): void;
  draftAll(): void;
  checkAll(): void;
  reviewNew(): void;
  preferences?: (() => void) | null;
  track?(set: PrrTrackSet): void;
  codespace?(): void;
}
interface PrrPrActions {
  build(data: PrrActionsData, on: PrrActionsOn): { root: HTMLSpanElement; menu: PrrMenuHandle };
  improveWords(n: number): string;
  draftWords(n: number): string;
  checkWords(n: number): string;
  CHECK: string;
  FORCED: string;
}
interface PrrUi { prActions: PrrPrActions }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.prActions) return;

  const improveWords = (n: number) => 'Improve ' + UI.kit.plural(n, 'comment', 'comments') + ' with AI';

  const draftWords = (n: number) => 'Draft ' + UI.kit.plural(n, 'reply', 'replies') + ' with AI';
  const CHECK = 'Check changes with AI';
  const checkWords = (n: number) => 'Check ' + UI.kit.plural(n, 'change', 'changes') + ' with AI';
  const FORCED = 'The history changed, so this reviews the whole pull request.';

  function build(data: PrrActionsData, on: PrrActionsOn) {
    // what GitHub does itself, then what this extension adds
    const github: PrrMenuItem[] = [];
    // also a button beside Review tools, which a narrow bar leaves out
    if (data.unsent) github.push({ label: 'Finish your review', count: data.unsent, hint: 'Opens Files changed. Submits nothing.', onSelect: () => on.finish() });
    if (data.codespace) github.push({ label: 'Review in codespace', hint: 'Opens GitHub\u2019s codespace for this pull request', onSelect: () => on.codespace!() });
    const ours: PrrMenuItem[] = [];
    const shut = data.state && data.state !== 'open' ? 'Adds no comments, as the pull request is ' + String(data.state).toLowerCase() + '.' : '';
    const run = (label: string, hint: string, onSelect: () => void): PrrMenuItem => (data.running ? { label, hint: 'An AI review is already running', disabled: true } : { label, hint: shut ? 'Checks the code. ' + shut : hint, onSelect });
    if (data.canRun !== false) {
      ours.push(run('Run AI review', 'Adds pending comments for you to check', () => on.runReview()));
      if (data.newCommits) ours.push(run('Review new commits', data.newCommits.forced ? FORCED : UI.kit.plural(data.newCommits.count, 'commit', 'commits') + ' since your review. Adds pending comments.', () => on.reviewNew()));
    }
    if (data.improve != null) {
      ours.push(data.improve
        ? { label: 'Improve comments with AI', count: data.improve, hint: 'Suggests wording for each one you marked Needs work', onSelect: () => on.improve() }
        : { label: 'Improve comments with AI', hint: 'Set a comment to Needs work first', disabled: true });
    }
    if (data.notReady && on.preferences) ours.push({ label: data.notReady === 'off' ? 'Improve with AI is off' : 'AI is not connected', hint: 'Set it up in Better Code Review preferences', onSelect: () => on.preferences!() });
    if (data.drafts) ours.push({ label: 'Draft replies with AI', count: data.drafts, hint: 'You check and send each one', onSelect: () => on.draftAll() });
    if (data.checks) ours.push({ label: CHECK, count: data.checks, hint: 'Reads the new commits. Posts nothing.', onSelect: () => on.checkAll() });
    if (data.aiPending) ours.push({ label: 'Delete all AI comments', count: data.aiPending, hint: 'Keeps the ones you edited. Asks first.', danger: true, onSelect: () => on.deleteAll() });
    if (on.preferences) ours.push({ label: 'Preferences', onSelect: () => on.preferences!() });
    // said only where something in the menu calls the AI
    const calls = !!(data.improve || data.drafts || data.checks || data.canRun !== false);
    const menu = UI.menu.build({ label: 'Review tools', footer: calls ? 'Items that name AI use your AI plan.' : '', groups: [
      { title: 'Comments to track', items: (data.sets || []).map(({ set, label, count, selected }) => ({ label, count, selected, onSelect: () => on.track!(set) })) },
      { title: 'GitHub', items: github },
      { title: 'Better Code Review', items: ours }
    ] });
    return { root: menu.root, menu };
  }

  UI.prActions = { build, improveWords, draftWords, checkWords, CHECK, FORCED };
})(self);
