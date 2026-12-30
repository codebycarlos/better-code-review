import { screen, comment, file, el, top, seen, wired } from './page.ts';

export default { title: '5a/7 Empty and error states', parameters: { ui: ['notice'] } };
const UI = self.PRRUI;
const W = UI.notice.WORDS;

const at = (words: any, tone: string, action?: string) => () => screen('error',
  UI.notice.build({ text: words, tone, action: action ? { label: action, onSelect: () => {} } : null }).root,
  file('src/cart/total.ts', comment({ convention: null })));

export const GitHubUnreachable = { render: at(W.unreachable, 'error', 'Try again') };
export const CommentGone = { render: at(W.gone, 'warning', 'Copy') };
export const ReviewSubmitted = { render: at(W.submitted, 'warning', 'Copy') };
export const CouldNotCopy = { render: at(W.copy, 'error') };
export const NewerSavedReview = { render: at(W.newer, 'warning') };
export const NoCommentsAtAll = { render: () => screen('empty', top({ own: false, reviewed: false }),
  el('p', { class: 'prr-muted' }, 'No comments yet: no strip, no bulk button and nothing under the files.')) };

// reached through the comment's own buttons and menu items. The menu takes only real presses, so its item is run here.
type Play = { canvasElement: HTMLElement };
const click = async (canvas: HTMLElement, selector: string) => ((await seen(canvas, selector)) as HTMLElement).click();
const opening = (found: object) => ({
  render: () => wired(screen('error', file('src/cart/total.ts', comment({ kind: 'waiting', convention: null }))), (message) => (message.op === 'find_checkouts' ? found : undefined)),
  play: async ({ canvasElement }: Play) => {
    const made = await seen(canvasElement, '.gh-comment') as HTMLElement;
    const items = () => { const hit = self.PRR.block.hit(made); return hit ? self.PRR.actions.items(hit) : []; };
    let item;
    while (!(item = items().find((one) => one.key === 'editor'))) await new Promise((next) => setTimeout(next, 50));
    item.run!();
  }
});
export const NoCopyOfTheRepository = opening({ ok: true, folders: [] });
export const CouldNotOpenInEditor = opening({ ok: false, state: 'host-error' });
export const CouldNotCopyTheLink = {
  render: () => screen('error', file('src/cart/total.ts', comment({ kind: 'waiting', convention: null, copy: false }))),
  play: async ({ canvasElement }: Play) => {
    const button = await seen(canvasElement, 'button[aria-label="Copy link"]') as HTMLElement;
    button.focus();
    button.click();
  }
};
export const CouldNotReadAllComments = { render: () => screen('error', top({ unread: true }), file('src/cart/total.ts', comment({ convention: null }))) };
