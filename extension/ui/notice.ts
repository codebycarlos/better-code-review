// A message about something that did not work: what happened, what to do next, and at most one button.
// build({ tone: 'error' | 'warning' | 'success' | 'muted', text, action: { label, onSelect } })
interface PrrNoticeData { tone?: string; text: string; action?: { label: string; onSelect(): void } | null }
interface PrrNotice {
  build(data: PrrNoticeData): { root: HTMLDivElement };
  WORDS: Record<'unreachable' | 'gone' | 'submitted' | 'copy' | 'note' | 'newer', string>;
}
interface PrrUi { notice: PrrNotice }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.notice) return;
  const { el, icon } = UI.kit;

  const WORDS = {
    unreachable: 'GitHub could not be reached. Your text is kept.',
    gone: 'This comment is no longer on GitHub. Your text is kept.',
    submitted: 'You have already submitted this review, so this change was not saved.',
    copy: 'Could not copy. Try again.',
    note: 'Could not save the note. Your text is kept. Try again.',
    newer: 'This review was saved by a newer version. Update the extension on chrome://extensions, then reload this page.'
  };

  function build(data: PrrNoticeData) {
    const tone = ['warning', 'success', 'muted'].includes(data.tone as string) ? data.tone : 'error';
    const calm = tone === 'success' || tone === 'muted';
    const action = data.action
      ? el('button', { type: 'button', class: 'prr-button prr-button-small' }, data.action.label)
      : null;
    if (action) action.addEventListener('click', () => data.action!.onSelect());
    return { root: el('div', { class: 'prr-notice-box prr-' + tone, role: calm ? 'status' : 'alert' }, tone === 'muted' ? null : icon(tone === 'success' ? 'check' : 'alert'), el('p', {}, data.text), action) };
  }

  UI.notice = { build, WORDS };
})(self);
