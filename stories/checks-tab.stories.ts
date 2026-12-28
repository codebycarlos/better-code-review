import { screen } from './page.ts';

export default { title: '8b/11 Checks tab', parameters: { ui: ['checks-list'] } };
const UI = self.PRRUI;
// the colours and the code font content/checks.js gives its pane, so the story looks like the Checks tab
const VARS = '.prr-checks-story{--c-fg:var(--fgColor-default);--c-muted:var(--fgColor-muted);--c-bg:var(--bgColor-default);--c-line:var(--borderColor-default);--c-attn:var(--fgColor-attention);--c-ok:var(--fgColor-success);--c-bad:var(--fgColor-danger);--c-link:var(--fgColor-accent);--c-subtle:var(--bgColor-muted);color:var(--c-fg);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;overflow-wrap:break-word}'
  + '.prr-checks-story code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--bgColor-neutral-muted);padding:.2em .4em;border-radius:6px}.prr-checks-story h1,.prr-checks-story h2{font-size:16px;margin:0}';

const tab = (data: PrrChecksData) => () => {
  const style = document.createElement('style');
  style.textContent = VARS + UI.checksList.CSS;
  const title = document.createElement('h1');
  title.textContent = 'AI review';
  const box = document.createElement('div');
  box.className = 'prr-checks-story';
  box.append(title, UI.checksList.build(data, { tryAgain: () => {} }));
  return screen('checks-tab', style, box);
};

const ran = (name: string, titles: string[] = [], note = '') => ({ name, state: 'ran', note, ids: titles, found_count: titles.length, findings: titles.map((title) => ({ id: title, title })) });
const off = (name: string, state: string, note: string) => ({ name, state, note, ids: [] as string[], found_count: 0, findings: [] as { id: string; title: string }[] });

const reviewed = {
  base: '/acme/widgets/pull/12/files',
  conventions: { state: 'used', note: '', count: 4, list: [
    { title: 'A lookup is checked before it is used', state: 'broken', section: 'Errors', text: 'Check what `find` returns.', findings: [{ id: 'A lookup is not checked', title: 'A lookup is not checked' }] },
    { title: 'Totals are rounded once', state: 'followed', section: 'Money', source: 'AGENTS.md', url: 'https://example.com/conventions', text: 'Round at the **end**, not on each line.' },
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

export const WithConventions = { render: tab(reviewed as PrrChecksData) };
export const OnGitHub = {
  render: () => {
    const node = tab(reviewed as PrrChecksData)();
    const list = (node.shadowRoot || node).querySelector<PrrChecksElement>('.prr-checks-list');
    if (list) list.setComments(new Map([['Saved carts are not restored', 1], ['The `discount` is applied twice', 2]]));
    return node;
  }
};
export const NoConventions = { render: tab({ conventions: { state: 'none' }, checks: [ran('General', ['The discount is applied twice']), ran('Security'), ran('Tests')], files: {} }) };
export const ConventionsNotLoaded = { render: tab({ conventions: { state: 'not_loaded', note: 'docs/conventions/tests.md could not be read.' }, checks: [], files: {} }) };

// a long convention list: a few not followed, the rest in the folded groups
const many = Array.from({ length: 300 }, (unused, i) => ({ title: 'Convention ' + (i + 1) + ': a result is checked before use', section: 'Errors',
  state: i < 4 ? 'broken' : i < 180 ? 'followed' : i < 260 ? 'not_applicable' : 'tool', text: 'Check what `find` returns.', findings: [] }));
export const ThreeHundredConventions = { render: tab({ conventions: { state: 'used', note: '', count: 300, list: many }, checks: [ran('Conventions', [], '4 of 300 broken')], files: {} }) };
