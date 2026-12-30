// Every failure the helper can answer with, in the notice the page shows for it.
export default { title: 'Failures' };

const load = async () => {
  await import('../extension/lib/protocol.js' as string);
  self.PRR = Object.assign(self.PRR || {}, { contract: self.PRR_CONTRACT, config: { shadowMode: 'open' } });
  await import('../extension/ui/errors.js' as string);
  return {};
};

const failed = (state: string, detail?: string) => ({
  loaders: [load],
  parameters: { failure: state },
  render: () => {
    const UI = self.PRRUI;
    const made = UI.shadow('div', 'prr-block', UI.notice.build({ text: UI.errors.words({ state, detail }) }).root);
    made.host.style.maxWidth = '480px';
    return made.host;
  }
});

export const HostMissing = failed('host-missing');
export const HostError = failed('host-error');
export const NoReview = failed('no-review');
export const ReviewMissing = failed('review-missing');
export const ReviewUnreadable = failed('review-unreadable');
export const BadMessage = failed('bad-message');
export const BadOp = failed('bad-op');
export const Protocol = failed('protocol');
export const NotAllowed = failed('not-allowed');
export const FindingMissing = failed('finding-missing');
export const NoPlace = failed('no-place');
export const Refused = failed('refused');
export const HeadMoved = failed('head-moved');
export const GitHub = failed('github');
export const Storage = failed('storage');
export const StorageFull = failed('storage-full');

// what Chrome or the helper says decides these words
export const HelperSetUpForAnotherCopy = failed('host-missing', 'Access to the specified native messaging host is forbidden.');
export const ReloadToFinishTheUpdate = failed('host-error', 'The extension was reloaded.');
export const NotTurnedOn = failed('not-allowed', 'Better Code Review is not turned on.');
