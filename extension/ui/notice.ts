// A message about something that did not work: what happened, what to do next, and at most one button.
// build({ tone: 'error' | 'warning' | 'success' | 'info' | 'muted', text, action: { label, onSelect } })
// ui/banner.js builds its banners with it.
interface PrrNoticeData { tone?: string; text: string; action?: { label: string; onSelect(): void } | null }
interface PrrNotice {
  build(data: PrrNoticeData): { root: HTMLDivElement };
  WORDS: Record<'unreachable' | 'gone' | 'submitted' | 'copy' | 'newer', string>;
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
    newer: 'This review was saved by a newer version. Update the extension on chrome://extensions, then reload this page.'
  };

  function build(data: PrrNoticeData) {
    const tone = ['warning', 'success', 'info', 'muted'].includes(data.tone as string) ? data.tone : 'error';
    const calm = tone === 'success' || tone === 'info' || tone === 'muted';
    // dismissing is a cross that says Dismiss on hover, never the word
    const cross = !!data.action && data.action.label === 'Dismiss';
    const action = data.action
      ? (cross ? UI.kit.button(icon('x'), { 'aria-label': 'Dismiss' }, 'small', 'icon', 'quiet') : UI.kit.button(data.action.label, null, 'small'))
      : null;
    if (action) action.addEventListener('click', () => data.action!.onSelect());
    return { root: el('div', { class: 'prr-notice-box prr-' + tone, role: calm ? 'status' : 'alert' }, tone === 'muted' ? null : icon(tone === 'success' ? 'check' : tone === 'info' ? 'info' : 'alert'), el('p', {}, data.text), action && cross ? UI.kit.tip(action, 'Dismiss') : action) };
  }

  UI.notice = { build, WORDS };
})(self);
