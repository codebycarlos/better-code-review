// "View changes since my review" on the pull request's first tab, drawn by the pass that draws it on github.com.
import { screen, product, el } from './page.ts';
import { github, tabLayout } from './github-page.ts';
import { HEAD, OLD, review, commitRow, pullData } from './since-timeline.ts';

export default { title: 'New features/Changes since my review' };

const load = async () => {
  await product();
  await import('../extension/content/anchors/reviewers.js' as string);
  await import('../extension/content/anchors/timeline.js' as string);
  await import('../extension/content/since-review.js' as string);
  return {};
};

const page = (commit: string) => (args: unknown, { globals }: { globals: Record<string, string> }) => {
  const layout = tabLayout(globals);
  let meta = document.querySelector('meta[name="user-login"]') as HTMLMetaElement;
  if (!meta) meta = document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'user-login' }));
  meta.content = 'sam';
  const timeline = el('div', { class: 'gh-timeline js-discussion' });
  // Overview's own review entry has not been seen with a "View reviewed changes" link, so there is nothing to stand beside
  timeline.innerHTML = layout === 'overview'
    ? '<p class="prr-muted">With the Overview preview on, GitHub has not been seen to draw "View reviewed changes", so no link is added.</p>' + commitRow(HEAD)
    : pullData() + review(1, 'sam', commit) + commitRow(HEAD);
  const node = github(layout, {}, timeline);
  queueMicrotask(() => self.PRR.sinceReview.draw({ owner: 'acme', repo: 'widgets', pr: '42', onConversation: true } as PrrPageContext));
  // no top buttons here: this story is about the timeline
  delete node.dataset.storyTop;
  return screen('changes-since', node);
};

const story = (commit: string, overview?: string) => ({ loaders: [load], render: page(commit), globals: { overview } });
export const OverviewOff = story(OLD, 'off');
export const OverviewOffNothingNew = story(HEAD, 'off');
export const OverviewOn = story(OLD, 'on');
