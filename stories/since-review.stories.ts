// "View changes since my review" beside GitHub's own button, drawn by the pass that draws it on github.com.
import { HEAD, OLD, review, reviewWith, thread, comment, pullData } from './since-timeline.ts';
export default { title: 'Changes since your review' };

const load = async () => {
  self.chrome = self.chrome || {};
  self.chrome.runtime = self.chrome.runtime || { getManifest: () => ({ version: '0' }) };
  await import('../extension/lib/protocol.js' as string);
  await import('../extension/lib/render.js' as string);
  const loop = self.PRR.loop;
  self.PRR.loop = loop || { watch() {}, schedule() {}, register() {} };
  await import('../extension/content/anchors/page.js' as string);
  await import('../extension/content/anchors/reviewers.js' as string);
  await import('../extension/content/anchors/timeline.js' as string);
  await import('../extension/content/since-review.js' as string);
  return {};
};

const story = (commit: string, more?: object, entry?: string) => ({
  loaders: [load],
  ...more,
  render: () => {
    let meta = document.querySelector('meta[name="user-login"]') as HTMLMetaElement;
    if (!meta) meta = document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'user-login' }));
    meta.content = 'you';
    const root = document.createElement('div');
    root.style.cssText = 'max-width:760px;padding:16px';
    root.innerHTML = pullData() + (entry || review(1, 'you', commit));
    // the pass reads the whole page, so the story is in it before the pass runs
    queueMicrotask(() => self.PRR.sinceReview.draw({ owner: 'acme', repo: 'widgets', pr: '42', onConversation: true } as PrrPageContext));
    return root;
  }
});

export const NewCommits = story(OLD);
export const NewCommitsNarrow = story(OLD, { globals: { viewport: { value: 'narrow' } } });
export const CommentMenu = story(OLD, {}, reviewWith(1, 'you', OLD, thread(comment(5, 'you'), 'e'.repeat(64)).replace('<details>', '<details open>')));
export const NothingNew = story(HEAD);
export const BranchRewritten = story('');
