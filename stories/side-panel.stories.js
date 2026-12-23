// The side panel's pull requests, with a made-up board. Light or dark follows the computer, as the panel does.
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

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const TITLES = { 42: 'Keep the cart total right', 43: 'Add a discount for large orders', 44: 'Show prices with two decimals', 45: 'Save the cart between visits', 46: 'Tidy the checkout form', 47: 'Fix the empty cart message' };
const card = (pr, group, headline, detail, more) => ({ owner: 'acme', repo: 'widgets', pr, title: TITLES[pr], own: false, group, headline, detail, at: '', ...more });
const cards = () => [
  card(42, 'turn', '20 pending comments', 'Not submitted yet'),
  card(43, 'turn', 'Author pushed 3 commits', 'Since your review,', { at: ago(2 * 1440) }),
  card(44, 'turn', '8 comments need a reply', 'From 3 reviewers', { own: true }),
  card(45, 'turn', 'The AI review failed', 'Ran out of AI plan usage'),
  card(46, 'waiting', 'Waiting for the author', 'You requested changes', { at: ago(2 * 1440) }),
  card(47, 'done', 'Merged', 'Merged', { at: ago(3 * 1440) })
];
const board = (more) => ({ ok: true, error: '', checked_at: ago(2), cards: cards(), ...more });

// `reply` null is a helper that has not answered yet
const show = (reply, words) => () => {
  const root = document.createElement('div');
  root.style.cssText = 'max-width:360px';
  const style = document.createElement('style');
  style.textContent = base + panel;
  const host = document.createElement('main');
  host.className = 'prr-main';
  root.append(style, host);
  self.PRRUI.reviews.mount(host, {
    words: () => words || 'The helper did not answer. Press Refresh.',
    open: () => {},
    currentUrl: async () => 'https://github.com/acme/widgets/pull/42',
    call: () => (reply === null ? new Promise(() => {}) : Promise.resolve(reply))
  });
  return root;
};

export const Cards = { render: show(board()) };
export const Loading = { render: show(null) };
export const NothingNeedsYou = { render: show(board({ cards: cards().filter((c) => c.group !== 'turn') })) };
export const Empty = { render: show(board({ cards: [] })) };
export const Offline = { render: show(board({ error: 'offline', checked_at: ago(12) })) };
export const SignedOut = { render: show(board({ error: 'signed-out', cards: [], checked_at: '' })) };
export const NoGh = { render: show(board({ error: 'no-gh', cards: [], checked_at: '' })) };
export const NoHelper = { render: show({ ok: false }, 'The helper is not set up. Run ./install in the extension folder, then reload this extension on chrome://extensions.') };
