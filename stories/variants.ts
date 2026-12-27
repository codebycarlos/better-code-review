// The four places of GitHub's own controls that the extension sits beside, with sizes measured on 25 Dec 2026.
// Classic and new Files changed and the Conversation tab have 28px buttons; the Overview preview's header has 32px ones.
// Written by hand: shared by the stories and tests/browser/variants.spec.ts.
const gh = (label: string, cls = '', small = true) => '<button type="button" class="btn gh-btn ' + (small ? 'btn-sm gh-btn-small ' : '') + cls + '">' + label + '</button>';

export const VARIANT_CSS = `
html[data-color-mode="dark"] { --bgColor-default: #0d1117; --bgColor-muted: #151b23; --fgColor-default: #f0f6fc; --fgColor-muted: #9198a1; --borderColor-default: #3d444d; --button-default-bgColor-rest: #212830; --button-default-borderColor-rest: #3d444d; --button-default-fgColor-rest: #f0f6fc; }
.gh-btn { box-sizing: border-box; display: inline-flex; align-items: center; height: 32px; margin: 0; padding: 0 12px; border: 1px solid #8884; border-radius: 6px; background: #8881; color: inherit; font: 500 14px/20px -apple-system, sans-serif; white-space: nowrap; }
.gh-btn-small { height: 28px; padding: 0 8px; font-size: 12px; }
.gh-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; position: sticky; top: 0; padding: 8px 16px; background: var(--bgColor-default, Canvas); z-index: 1; }
.gh-bar > .gh-grow { margin-right: auto; }
@media (max-width: 500px) { .gh-bar .pr-review-tools { display: flex; flex-wrap: wrap; gap: 8px; max-width: 100%; } }
/* GitHub floats what stands in the classic review tools */
.pr-review-tools { flex: none; }
.pr-review-tools .diffbar-item { float: left; }
.pr-review-tools .diffbar-item + .diffbar-item { margin-left: 0; }
.pr-review-tools .diffbar-item:first-child { margin-right: 8px; }
.gh-head-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 16px; }
.gh-head-row h1 { margin: 0; font-size: 24px; }
.gh-header-actions, .gh-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.gh-files { padding: 0 16px; }
.gh-files .file { border: 1px solid #8884; border-radius: 6px; height: 160px; }
`;

const file = '<div class="gh-files"><div class="file" data-tagsearch-path="src/a.ts"><div class="file-header">src/a.ts</div></div></div>';
const title = '<h1>A made-up change #42</h1>';

export const VARIANTS: Record<string, { suffix: string; body: string; theirs: string[]; last?: string }> = {
  'classic Files changed': {
    suffix: '/files',
    body: '<div class="pr-toolbar gh-bar"><span class="gh-grow">Changes from all commits</span><div class="pr-review-tools"><div class="diffbar-item">' + gh('Ask Copilot') +
      '</div><div class="diffbar-item js-reviews-container">' + gh('Review changes', 'js-reviews-toggle') + '</div></div></div>' + file,
    theirs: ['.diffbar-item > .gh-btn >> nth=0', '.js-reviews-toggle'], last: '.js-reviews-toggle'
  },
  'new Files changed': {
    suffix: '/changes',
    body: '<section class="stickyHeader__story gh-bar"><span class="gh-grow">All commits</span><span>0 / 1 viewed</span>' +
      gh('Submit review', 'ReviewMenuButton__story') + '</section>' + file,
    theirs: ['button[class*="ReviewMenuButton"]'], last: 'button[class*="ReviewMenuButton"]'
  },
  Conversation: {
    suffix: '',
    body: '<div class="gh-header-show"><div class="gh-head-row">' + title + '<div class="gh-header-actions">' + gh('Edit') + gh('Code') + '</div></div></div>',
    theirs: ['.gh-header-actions > .gh-btn >> nth=0', '.gh-header-actions > .gh-btn >> nth=1']
  },
  Overview: {
    suffix: '',
    body: '<header class="prc-PageLayout-Header-story"><div class="constrainedHeader__story gh-head-row">' + title + '<div data-component="PH_Actions" class="gh-actions">' + gh('Code', '', false) + '</div></div>' +
      '<nav class="prc-UnderlineNav-UnderlineWrapper-story" aria-label="Pull request"><a href="/acme/widgets/pull/42" aria-current="page">Overview</a> <a href="/acme/widgets/pull/42/commits">Commits</a> <a href="/acme/widgets/pull/42/checks">Checks</a> <a href="/acme/widgets/pull/42/changes">Files changed</a></nav></header>' +
      '<section class="stickyHeader__story" style="display:none">' + gh('Submit review', 'ReviewMenuButton__story') + '</section>' +
      '<section aria-label="Reviewers" data-overview-sidebar-item="true" style="width:296px;padding:0 16px"><h4><button type="button" class="disclosureHeader__story">Reviewers</button></h4><div>No reviewers</div></section>',
    theirs: ['[data-component="PH_Actions"] > .gh-btn']
  }
};

export const variantName = ({ files, overview, tab }: { files?: string; overview?: string; tab?: string }) => (tab === 'files' ? (files === 'new' ? 'new' : 'classic') + ' Files changed' : overview === 'on' ? 'Overview' : 'Conversation');
