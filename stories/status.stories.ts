import { el, press } from './page.ts';

export default { title: '5a/1 Status', parameters: { ui: ['set-status', 'comment-block', 'menu'] } };

const UI = self.PRRUI;
const nothing = () => {};
const on = { set: nothing, resolve: nothing, unresolve: nothing, copy: () => Promise.resolve(true), draft: nothing, improve: nothing, check: nothing, showCheck: nothing } as unknown as PrrCommentOn;
// the shadow root reads this, so it is set before the parts are drawn
const openRoots = () => { self.PRR = Object.assign(self.PRR || {}, { config: { ...(self.PRR || {}).config, shadowMode: 'open' } }) as unknown as Prr; };
// drawn by hand, not by the page's own code: only the parts under the comment are on show
const card = (under: HTMLElement) => {
  const { host } = UI.shadow('div', 'prr-block', under);
  host.classList.add('prr-thread');
  return el('div', { class: 'gh-page prr-part' }, el('div', { class: 'gh-column' }, el('section', { class: 'gh-box file' }, el('div', { class: 'gh-file' }, 'src/cart/total.ts'),
    el('div', { class: 'gh-thread' }, el('div', { class: 'gh-body', style: 'padding:0 16px' }, el('p', {}, 'Could this return early?')), host))));
};
const foot = (data: Partial<PrrCommentData>) => () => { openRoots(); return card(UI.commentBlock.footer({ kind: 'posted', submitted: true, canResolve: true, ...data }, on)!.root); };
const STATUS = '[data-act="status"]';
const dark = { globals: { theme: 'dark' } };
const narrow = { globals: { viewport: { value: 'narrow' } } };

export const PendingNeedsWork = { render: foot({ kind: 'pending', submitted: false, status: 'improve' }) };
export const PendingMenu = { render: foot({ kind: 'pending', submitted: false, status: 'ready' }), play: press(STATUS) };
export const Open = { render: foot({}) };
export const OpenMenu = { render: foot({}), play: press(STATUS) };
export const OpenMenuDark = { ...dark, render: foot({}), play: press(STATUS) };
export const CannotResolveMenu = { render: foot({ canResolve: false }), play: press(STATUS) };
export const WaitingForGitHub = { render: foot({ busy: true }), play: press(STATUS) };
export const ToReply = { render: foot({ kind: 'waiting', status: 'reply', others: true }) };
export const ToReplyMenu = { render: foot({ kind: 'waiting', status: 'reply', others: true }), play: press(STATUS) };
export const Addressed = { render: foot({ status: 'addressed' }) };
export const NewReply = { render: foot({ kind: 'waiting', status: 'addressed', newReply: true }) };
export const NewReplyDark = { ...dark, render: foot({ kind: 'waiting', status: 'addressed', newReply: true }) };
export const NewReplyNarrow = { ...narrow, render: foot({ kind: 'waiting', draft: true, status: 'addressed', newReply: true }) };
export const Resolved = { render: foot({ resolved: true }) };
export const ResolvedMenu = { render: foot({ resolved: true }), play: press(STATUS) };
export const ResolvedAndCannotUnresolve = { render: foot({ resolved: true, canResolve: false }) };
