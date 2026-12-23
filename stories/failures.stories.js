// Every failure the helper can answer with, in the words the page shows for it.
export default { title: 'Failures' };

const load = async () => {
  await import('../extension/lib/protocol.js');
  self.PRR = Object.assign(self.PRR || {}, { contract: self.PRR_CONTRACT });
  await import('../extension/ui/errors.js');
  return {};
};

const failed = (state) => ({
  loaders: [load],
  parameters: { failure: state },
  render: () => {
    const root = document.createElement('div');
    root.className = 'prr-part';
    root.style.cssText = 'max-width:480px;padding:16px';
    const style = document.createElement('style');
    style.textContent = self.PRRUI.errors.css;
    const message = self.PRRUI.errors.build({ dismiss: () => {} });
    message.show(self.PRRUI.errors.words({ state }));
    root.append(style, message.root);
    return root;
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
export const OutsideCheckout = failed('outside-checkout');
export const NoCheckout = failed('no-checkout');
export const NoFile = failed('no-file');
export const EditorMissing = failed('editor-missing');
