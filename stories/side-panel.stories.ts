import { seen } from './seen.ts';
// The side panel's unfinished work and inbox, with made-up pull requests. Light or dark follows the computer, as the panel does.
import base from '../extension/ui/base.css?inline';
import panel from '../extension/panel/panel.css?inline';

// render.js asks the extension for its version, which a story has none of
const load = async () => {
  self.chrome = self.chrome || {};
  self.chrome.runtime = self.chrome.runtime || { getManifest: () => ({ version: '0' }) };
  await import('../extension/lib/protocol.js' as string);
  await import('../extension/lib/render.js' as string);
  await import('../extension/lib/inbox.js' as string);
  await import('../extension/ui/kit.js' as string);
  await import('../extension/ui/notice.js' as string);
  await import('../extension/ui/banner.js' as string);
  await import('../extension/panel/reviews.js' as string);
  await import('../extension/panel/inbox.js' as string);
  return {};
};

export default { title: 'Side panel', loaders: [load] };

const card = (pr: string | number, title: string, more?: object) => ({ owner: 'acme', repo: 'widgets', pr, title, pending: 0, improve: 0, ready: 0, notes: 0, drafts: 0, ...more }) as unknown as PrrSeenCard;
const several = [
  card('42', 'Keep the cart total right', { pending: 5, improve: 1, ready: 2 }),
  card('43', 'Add a discount for large orders', { notes: 2 }),
  card('44', 'Show prices with two decimals', { pending: 1, drafts: 1 })
];
const long = [
  card('1284', 'Retry the order upload when the server says it is busy, and keep the order of items in packages/checkout/src/basket/queue', { pending: 12, improve: 3, ready: 9, notes: 4, drafts: 2 })
];

const row = (pr: string | number, title: string, more?: object) => ({ owner: 'acme', repo: 'widgets', pr, title, author: '', reason: '', ...more });
// the answer as lib/inbox.js gives it: the rows of the three sections
type Row = ReturnType<typeof row>;
const answer = (review: Row[] = [], action: Row[] = [], ready: Row[] = [], more: object = {}): { state: string; at: number; sections: { rows: Row[]; failed?: boolean }[] | null } => ({ state: 'ok', at: Date.now(), sections: [review, action, ready].map((rows) => ({ rows })), ...more });
const waiting = answer(
  [row(51, 'Add a discount for large orders', { author: 'sam-k' }), row(48, 'Show prices with two decimals', { author: 'alex-r' })],
  [row(39, 'Round the delivery cost', { reason: 'Merge conflicts' })],
  [row(37, 'Fix the empty basket message')]
);
const failed = answer([row(51, 'Add a discount for large orders', { author: 'sam-k' })]);
failed.sections![1]!.failed = true;

// `cards` null is a list that is still being read, and so is an `inbox` of null. `off` shows the line for the switch.
type Card = PrrSeenCard;
// `fails` names the call on the list that throws
const show = (cards: Card[] | null, inbox: object | null = waiting, { off = false, fails = '' } = {}) => () => {
  const failing = (name: string) => { if (fails === name) throw new Error(name); };
  const root = document.createElement('div');
  root.style.cssText = 'max-width:360px';
  const style = document.createElement('style');
  style.textContent = base + panel;
  const main = document.createElement('main');
  main.className = 'prr-main';
  if (off) {
    const note = document.createElement('p');
    note.className = 'prr-status';
    note.textContent = 'Better Code Review is off, so nothing is added to GitHub. This panel still works.';
    main.append(note);
  }
  const top = document.createElement('div');
  top.id = 'reviews';
  const under = document.createElement('div');
  under.id = 'inbox';
  main.append(top, under);
  root.append(style, main);
  let last: Card[] | null = null, left = cards, reviews: { redraw(): void } | null = null;
  const second = self.PRRUI.inbox.mount(under, {
    open: () => {},
    read: () => (inbox === null ? new Promise(() => {}) : Promise.resolve(inbox as any)),
    changed: () => { if (reviews) reviews.redraw(); }
  });
  reviews = self.PRRUI.reviews.mount(top, {
    open: () => {},
    inbox: second,
    currentUrl: async () => 'https://github.com/acme/widgets/pull/42',
    load: async () => { failing('load'); return left === null ? new Promise<Card[]>(() => {}) : left; },
    remove: async (gone: Card) => { failing('remove'); last = left; left = left!.filter((c: Card) => c !== gone); },
    restore: async () => { failing('restore'); left = last; }
  });
  second.load(false);
  return root;
};

const first = several.slice(0, 1);
export const Listed = { render: show(first) };
export const Removed = { render: show(several), play: async (story: { canvasElement: HTMLElement }) => { ((await seen(story.canvasElement, '.prrv-remove')) as HTMLElement).click(); } };
export const Several = { render: show(several) };
export const InBothLists = { render: show(first, answer([row(42, 'Keep the cart total right', { author: 'sam-k' }), row(51, 'Add a discount for large orders', { author: 'sam-k' })])) };
export const NoUnfinishedWork = { render: show([]) };
export const NothingNeedsYou = { render: show([], answer()) };
export const EverythingIsUnfinished = { render: show(first, answer([row(42, 'Keep the cart total right', { author: 'sam-k' })])) };
export const LongTitles = { render: show(long, answer([row(1290, long[0].title, { author: 'sam-k' })])) };
const forty = Array.from({ length: 40 }, (unused, i) => card(String(100 + i), 'Unfinished change ' + (i + 1), { pending: 1 + (i % 3) }));
export const FortyUnfinished = { render: show(forty) };
export const Loading = { render: show(null, null) };
export const InboxLoading = { render: show(first, null) };
export const SignedOut = { render: show(first, { state: 'signed-out', sections: null }) };
export const CouldNotRefresh = { render: show(first, { ...waiting, state: 'offline' }) };
export const CouldNotRefreshNoList = { render: show(first, { state: 'offline', sections: null }) };
export const AskedToSlowDown = { render: show(first, { ...waiting, state: 'offline', at: Date.now(), waitUntil: Date.now() + 600000 }) };
export const GitHubChanged = { render: show(first, { state: 'changed', sections: null }) };
export const OneSectionFailed = { render: show(first, failed) };
export const ExtensionOff = { render: show(first, waiting, { off: true }) };

type Play = { canvasElement: HTMLElement };
const click = async (canvas: HTMLElement, selector: string) => ((await seen(canvas, selector)) as HTMLElement).click();
export const CouldNotRemove = { render: show(several, waiting, { fails: 'remove' }), play: async ({ canvasElement }: Play) => { await click(canvasElement, '.prrv-remove'); } };
export const CouldNotPutBack = { render: show(several, waiting, { fails: 'restore' }), play: async ({ canvasElement }: Play) => { await click(canvasElement, '.prrv-remove'); await click(canvasElement, 'button[aria-label^="Undo removing"]'); } };
export const UnfinishedReviewsUnreadable = { render: show(several, waiting, { fails: 'load' }) };
