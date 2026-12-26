// The side panel's Inbox beside a pull request, as Chrome shows it. The panel is the Side panel story, in a frame.
import { screen, el } from './page.ts';
import { github, filesLayout, tabLayout } from './github-page.ts';

export default { title: 'New features/Side panel Inbox' };

const panel = (story: string, theme: string) => el('iframe', { title: 'Side panel', src: 'iframe.html?viewMode=story&id=side-panel--' + story + '&globals=theme:' + theme,
  style: 'flex: none; width: 360px; height: 640px; border: 0; border-left: 1px solid var(--borderColor-default)' });
const beside = (story: string) => (args: unknown, { globals }: { globals: Record<string, string> }) => {
  const layout = globals.tab === 'files' ? filesLayout(globals) : tabLayout(globals);
  const node = github(layout, {});
  delete node.dataset.storyTop;
  return screen('inbox', el('div', { style: 'display: flex' }, el('div', { style: 'flex: 1; min-width: 0' }, node), panel(story, globals.theme)));
};

export const BesideThePullRequest = { render: beside('several') };
export const AlsoUnfinished = { render: beside('in-both-lists') };
export const SignedOut = { render: beside('signed-out') };
