import { screen } from './page.js';

export default { title: '8b/11 Checks tab', parameters: { ui: ['checks-list'] } };
const UI = self.PRRUI;
const VARS = '.prr-checks-story{--c-fg:var(--fgColor-default,#1f2328);--c-muted:var(--fgColor-muted,#59636e);--c-line:var(--borderColor-default,#d1d9e0);color:var(--c-fg);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;overflow-wrap:anywhere}'
  + '[data-color-mode=dark] .prr-checks-story{--c-fg:#f0f6fc;--c-muted:#9198a1;--c-line:#3d444d}.prr-checks-story h1,.prr-checks-story h2{font-size:16px;margin:0}';

const tab = (data) => () => {
  const style = document.createElement('style');
  style.textContent = VARS + UI.checksList.CSS;
  const title = document.createElement('h1');
  title.textContent = 'AI review';
  const box = document.createElement('div');
  box.className = 'prr-checks-story';
  box.append(title, UI.checksList.build(data, { tryAgain: () => {} }));
  return screen('checks-tab', style, box);
};

const ran = (name, titles = [], note = '') => ({ name, state: 'ran', note, ids: titles, found_count: titles.length, findings: titles.map((title) => ({ id: title, title })) });
const off = (name, state, note) => ({ name, state, note, ids: [], found_count: 0, findings: [] });

const reviewed = {
  base: '/acme/widgets/pull/12/files',
  conventions: { state: 'used', note: '', count: 4, list: [
    { title: 'A lookup is checked before it is used', state: 'broken', section: 'Errors', text: 'Check what `find` returns.', findings: [{ id: 'A lookup is not checked', title: 'A lookup is not checked' }] },
    { title: 'Totals are rounded once', state: 'followed', section: 'Money', text: 'Round at the **end**, not on each line.' },
    { title: 'Every screen has a heading', state: 'not_applicable', section: 'Screens' },
    { title: 'Imports are sorted', state: 'tool', section: 'Style' }
  ] },
  checks: [
    ran('Conventions', ['A lookup is not checked'], '1 of 4 broken'),
    ran('Ticket', ['Saved carts are not restored']), ran('General', ['The `discount` is applied twice']), ran('Security'), ran('Tests'),
    ran('Lint', [], '1 of 2 ran. stylelint: no changed files of this kind'),
    off('Accessibility', 'skipped', 'No UI files changed'),
    off('Documentation', 'failed', 'It took too long.')
  ],
  ticket: { points: [{ text: 'A saved cart comes back', state: 'missing', note: 'Nothing reads it.' }, { text: 'A cart can be saved', state: 'met' }] },
  files: { total: 23, not_read_count: 2, not_read: [{ path: 'bun.lock', why: 'Written by a tool.' }, { path: 'src/cart/total.snap', why: 'A test snapshot.' }] }
};

export const WithConventions = { render: tab(reviewed) };
export const OnGitHub = {
  render: () => {
    const node = tab(reviewed)();
    const list = (node.shadowRoot || node).querySelector('.prr-checks-list');
    if (list) list.setComments(new Map([['Saved carts are not restored', 1], ['The `discount` is applied twice', 2]]));
    return node;
  }
};
export const NoConventions = { render: tab({ conventions: { state: 'none' }, checks: [ran('General', ['The discount is applied twice']), ran('Security'), ran('Tests')], files: {} }) };
export const ConventionsNotLoaded = { render: tab({ conventions: { state: 'not_loaded', note: 'docs/conventions/tests.md could not be read.' }, checks: [], files: {} }) };
