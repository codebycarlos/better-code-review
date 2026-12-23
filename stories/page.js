// What the stories share: an invented pull request (acme/widgets) in a stand-in for GitHub's page.
const UI = self.PRRUI;
export const { el, icon } = UI.kit;

export const screen = (name, ...children) => el('div', { class: 'gh-page prr-part', 'data-prr-screen': name }, el('div', { class: 'gh-column' }, ...children));
export const button = (label, kind) => el('button', { type: 'button', class: 'prr-button' + (kind ? ' prr-button-' + kind : '') }, label);

export const handlers = {
  copy: () => Promise.resolve(true),
  set: () => {},
  note: () => {},
  openInEditor: () => {},
  close: () => {},
  save: () => true,
  next: () => {},
  deleteAll: () => {},
  runReview: () => {}
};

export const CONVENTION = {
  title: 'Check a result before using it',
  text: 'A lookup that can find nothing is checked before its result is read.',
  code: 'const item = cart.find(id);\nif (!item) return 0;'
};
export const BODY = '`find` returns nothing when the item has left the cart, and the next line reads its price.';

function threeDots(data, on, own) {
  const github = own ? ['Edit', 'Delete'] : ['Copy link', 'Quote reply'];
  return UI.menu.build({
    kind: 'icon', icon: 'kebab', name: 'Comment actions',
    groups: [{ items: github.map((label) => ({ label })) }, UI.commentBlock.privateItems(data, on)]
  }).root;
}

// One review comment: GitHub's header and body, with the extension's parts where they go.
export function comment(options = {}) {
  const data = { kind: 'pending', aiReview: true, convention: CONVENTION, status: null, file: true, editor: 'Zed', ownPullRequest: false, ...options };
  const on = { ...handlers, ...options.on };
  const mine = data.kind === 'pending' || data.kind === 'posted';
  const author = data.author || (mine ? 'you' : 'sam-k');
  const node = el('article', { class: 'gh-comment' });
  const lines = (data.body || (data.nitpick ? 'Nitpick\n\n' + BODY : BODY)).split('\n\n');
  const draw = () => {
    const footer = UI.commentBlock.footer(data, { ...on, set: (status) => { data.status = status; draw(); node.querySelector('.prr-actions > .prr-anchor button').focus(); } });
    node.replaceChildren(...[
      el('header', { class: 'gh-head' }, el('span', { class: 'gh-avatar', 'aria-hidden': 'true' }), el('strong', {}, author),
        el('span', { class: 'prr-muted' }, data.when || 'now'), data.kind === 'pending' ? el('span', { class: 'gh-pending' }, 'Pending') : null,
        UI.commentBlock.label(data), threeDots(data, on, mine)),
      el('div', { class: 'gh-body' }, ...lines.map((line) => el('p', {}, ...line.split('`').map((part, i) => (i % 2 ? el('code', {}, part) : part))))),
      UI.commentBlock.convention(data, data.conventionClosed),
      footer ? footer.root : null
    ].filter(Boolean));
  };
  draw();
  return node;
}

export const file = (path, ...comments) => el('section', { class: 'gh-box' }, path ? el('div', { class: 'gh-file' }, path) : null, ...comments);
