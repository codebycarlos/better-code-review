// The warning about comments you have not submitted: "Finish your review" and its count, on the pull request's first tab.
import { screen, comment, el } from './page.ts';
import { github, tabLayout } from './github-page.ts';

export default { title: 'New features/Unsubmitted comments warning', parameters: { ui: ['pr-actions'] } };

const page = (unsent: number) => (args: unknown, { globals }: { globals: Record<string, string> }) => {
  const layout = tabLayout(globals);
  const note = layout === 'overview' ? [el('p', { class: 'gh-note' }, 'With the Overview preview on, nothing is added here. The toolbar number and the side panel still count these comments.')] : [];
  return screen('finish-review', github(layout, { unsent, more: Array(unsent - 1).fill(null) },
    ...note, el('div', { class: 'gh-timeline' }, comment({ react: layout === 'overview' }))));
};

export const OverviewOff = { render: page(3), globals: { overview: 'off' } };
export const OverviewOffOneComment = { render: page(1), globals: { overview: 'off' } };
export const OverviewOn = { render: page(3), globals: { overview: 'on' } };
