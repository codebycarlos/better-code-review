// The line content/main.js shows when GitHub's layout no longer matches, with its "Report this" link.
import { screen, el, product } from './page.ts';

export default { title: '5a/7 Empty and error states/Layout changed' };

let apply: (() => unknown) | null = null;
// main.js starts once and registers its pass; the story runs that pass on a page whose self-check fails
async function load() {
  await product();
  await import('../extension/lib/feedback.js' as string);
  const PRR = self.PRR;
  if (!apply) {
    const { register, start } = PRR.loop;
    PRR.loop.register = ((name: string, run: () => unknown) => { if (name === 'rows') apply = run; }) as typeof register;
    PRR.loop.start = () => {};
    await import('../extension/content/main.js' as string);
    Object.assign(PRR.loop, { register, start });
  }
}

function show() {
  const PRR = self.PRR, A = PRR.anchors;
  const held = [A.pageContext, A.pageKind, A.waiting, A.restartClock, PRR.selfcheck, PRR.setState] as const;
  Object.assign(A, { pageContext: () => ({ owner: 'acme', repo: 'widgets', pr: '42', onFiles: true }), pageKind: () => 'classic', waiting: () => false, restartClock: () => {} });
  PRR.selfcheck = { clear: () => {}, rows: () => ['pending'] } as unknown as typeof PRR.selfcheck;
  PRR.setState = () => {};
  apply!();
  [A.pageContext, A.pageKind, A.waiting, A.restartClock, PRR.selfcheck, PRR.setState] = held;
}

export const ReportThis = {
  loaders: [async () => { await load(); return {}; }],
  render: () => screen('layout', el('p', { class: 'prr-muted' }, 'GitHub\'s page, with nothing added to it.')),
  play: show
};
