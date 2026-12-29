// The AI review row in every state, drawn by its own files from answers a helper could give.
import { seen } from './seen.ts';
export default { title: 'Reviewers row', parameters: { ui: ['reviewer-row'] } };

const load = async () => {
  self.chrome = self.chrome || {};
  self.chrome.runtime = self.chrome.runtime || { getManifest: () => ({ version: '0' }) };
  await import('../extension/lib/protocol.js' as string);
  await import('../extension/lib/render.js' as string);
  self.PRR.config.shadowMode = 'open';
  await import('../extension/ui/confirm.js' as string);
  await import('../extension/ui/kit.js' as string);
  await import('../extension/ui/styles.js' as string);
  await import('../extension/ui/menu.js' as string);
  await import('../extension/ui/errors.js' as string);
  await import('../extension/ui/reviewer-state.js' as string);
  await import('../extension/ui/reviewer-row.js' as string);
  return {};
};

const review = { id: 'r1', head_sha: 'a1b2c3d4e5', created_at: '2026-01-02T10:05:00Z', decision: 'Request changes', rules: 12, findings: 3, matches_head: true };
const last = (state: string, more?: object) => ({ ok: true, last: { state, started_at: '2026-01-02T10:00:00Z', finished_at: '2026-01-02T10:06:00Z', ...more } });

const row = (state: string, status: object | null, info?: object) => ({
  loaders: [load],
  parameters: { row: { state, status, info: { ok: true, state: 'OPEN', login: 'sam', ...info } } },
  render: (args: unknown, { parameters }: { parameters: Record<string, any> }) => {
    const root = document.createElement('div');
    root.style.cssText = 'max-width:296px;padding:16px';
    const answers: Record<string, unknown> = {
      review_status: parameters.row.status,
      github_info: parameters.row.info,
      pending_comments: { ok: true, total: 2 }
    };
    self.PRRUI.reviewerRow.mount(root, {
      pr: { owner: 'acme', repo: 'widgets', pr: 42 },
      pageUser: 'sam',
      changes: (sha) => '/acme/widgets/pull/42/files/' + sha + '..HEAD',
      call: (op: string): Promise<any> => (answers[op] ? Promise.resolve(answers[op]) : new Promise(() => {}))
    });
    return root;
  }
});

export const Loading = row('loading', null);
export const NoHelper = row('no-helper', { ok: false, state: 'host-missing' });
export const HelperNotAnswering = row('unavailable', { ok: false, state: 'host-error' });
export const WrongSignIn = row('not-reviewed', { ok: true }, { login: 'alex' });
export const Reviewing = row('reviewing', { ok: true, running: { stage: 'Checking the conventions', done: 3, of: 12, quiet_seconds: 20, can_stop: true } });
export const Failed = row('failed', last('failed', { reason: 'Ran out of AI plan usage.' }));
export const Stopped = row('stopped', last('stopped'));
export const Unreadable = row('unreadable', last('unreadable'));
export const SavedNoReview = row('no-review', last('no_review', { answer: 'I could not find the pull request.' }));
export const Cancelled = row('cancelled', last('cancelled'));
export const NewCommits = row('new-commits', { ok: true, review: { ...review, matches_head: false } });
export const Partial = row('partial', { ...last('partial', { reason: 'The security check did not run.' }), review });
export const SomeCommentsAdded = row('result', { ok: true, review, comments: { added: 8, skipped: 0, failed: 6, total: 14 } });
export const Reviewed = row('reviewed', { ok: true, review });
export const NotReviewed = row('not-reviewed', { ok: true }, { state: 'MERGED', own: true });
export const AllAlreadyThere = row('result', { ok: true, review, comments: { added: 0, skipped: 9, failed: 0, total: 9 } });
export const MergedReviewed = row('reviewed', { ok: true, review }, { state: 'MERGED' });
// never connected: the button stays, and its dialog says an AI is needed (Confirm dialog, NeedsAnAi)
export const NeverConnected = row('not-reviewed', { ok: true, ai: 'none', commands: 'none' });
export const NeverConnectedWithSavedReview = row('reviewed', { ok: true, ai: 'none', commands: 'none', review });
export const AiNotAnswering = row('not-reviewed', { ok: true, ai: 'silent' });
export const NoReviewCommand = row('not-reviewed', { ok: true, commands: 'missing' });
export const BrokenCommandsFile = row('not-reviewed', { ok: true, commands: 'broken' });

export const ActionsOpen = {
  ...row('failed', last('failed', { reason: 'Ran out of AI plan usage.' })),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => (await seen(canvasElement, '.prr-rr-menu')).shadowRoot!.querySelector<HTMLElement>('button[aria-haspopup]')!.click()
};
