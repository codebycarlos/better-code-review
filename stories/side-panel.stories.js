// The side panel's pull requests, with made-up ones. Light or dark follows the computer, as the panel does.
import base from '../extension/ui/base.css?inline';
import panel from '../extension/panel/panel.css?inline';

// render.js asks the extension for its version, which a story has none of
const load = async () => {
  self.chrome = self.chrome || {};
  self.chrome.runtime = self.chrome.runtime || { getManifest: () => ({ version: '0' }) };
  await import('../extension/lib/protocol.js');
  await import('../extension/lib/render.js');
  await import('../extension/panel/reviews.js');
  return {};
};

export default { title: 'Side panel', loaders: [load] };

const card = (pr, title, more) => ({ owner: 'acme', repo: 'widgets', pr, title, pending: 0, improve: 0, ready: 0, notes: 0, drafts: 0, ...more });
const several = [
  card('42', 'Keep the cart total right', { pending: 5, improve: 1, ready: 2 }),
  card('43', 'Add a discount for large orders', { notes: 2 }),
  card('44', 'Show prices with two decimals', { pending: 1, drafts: 1 })
];
const long = [
  card('1284', 'Retry the order upload when the server says it is busy, and keep the order of items in packages/checkout/src/basket/queue', { pending: 12, improve: 3, ready: 9, notes: 4, drafts: 2 })
];

// `cards` null is a list that is still being read
const show = (cards) => () => {
  const root = document.createElement('div');
  root.style.cssText = 'max-width:360px';
  const style = document.createElement('style');
  style.textContent = base + panel;
  const host = document.createElement('main');
  host.className = 'prr-main';
  root.append(style, host);
  let left = cards;
  self.PRRUI.reviews.mount(host, {
    open: () => {},
    currentUrl: async () => 'https://github.com/acme/widgets/pull/42',
    load: () => (left === null ? new Promise(() => {}) : Promise.resolve(left)),
    remove: async (gone) => { left = left.filter((c) => c !== gone); }
  });
  return root;
};

export const Several = { render: show(several) };
export const One = { render: show(several.slice(0, 1)) };
export const Empty = { render: show([]) };
export const LongTitles = { render: show(long) };
export const Loading = { render: show(null) };
