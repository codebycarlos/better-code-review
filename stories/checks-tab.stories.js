import { screen } from './page.js';

export default { title: '8b/11 Checks tab' };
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

const ran = (name, titles = [], note = '') => ({ name, state: 'ran', note, titles });
const off = (name, state, note) => ({ name, state, note, titles: [] });

export const WithConventions = {
  render: tab({
    conventions: { state: 'used', note: '' },
    checks: [
      ran('Conventions', ['Cart total has no return type', 'This id is typed by hand', 'A lookup is not checked', 'A total is rounded twice'], '2 of 40 broken, 9 did not apply'),
      ran('Ticket', ['Saved carts are not restored']), ran('General', ['The discount is applied twice']), ran('Security'), ran('Tests'),
      ran('Lint', [], '1 of 2 ran. stylelint: no changed files of this kind'),
      off('Accessibility', 'skipped', 'No UI files changed'),
      off('One section', 'failed', 'Testing conventions: the reader did not show that it read them')
    ],
    files: { total: 23, not_read: [{ path: 'bun.lock' }, { path: 'src/cart/total.snap' }] }
  })
};
export const NoConventions = { render: tab({ conventions: { state: 'none' }, checks: [ran('General', ['The discount is applied twice']), ran('Security'), ran('Tests')], files: {} }) };
export const ConventionsNotLoaded = { render: tab({ conventions: { state: 'not_loaded', note: 'docs/conventions/tests.md could not be read.' }, checks: [], files: {} }) };
