// Our parts in each of GitHub's layouts, chosen with the "Files changed" and "Overview" controls in the toolbar.
import { screen, comment } from './page.ts';
import { VARIANTS, VARIANT_CSS, variantName } from './variants.ts';

export default { title: 'GitHub layouts', parameters: { ui: ['pr-actions', 'menu'] } };

const layout = (tab: string) => (args: unknown, { globals }: { globals: Record<string, string> }) => {
  const style = document.createElement('style');
  style.textContent = VARIANT_CSS;
  const page = document.createElement('div');
  page.dataset.storyTop = '';
  page.story = { own: true };
  page.innerHTML = VARIANTS[variantName({ ...globals, tab })].body;
  const box = page.querySelector<HTMLElement>('.file');
  if (box) { box.style.height = 'auto'; box.append(comment({ react: globals.files === 'new' })); }
  // Overview draws its review threads as the new Files changed does
  else if (tab === 'conversation') page.append(comment({ react: globals.overview === 'on' }));
  return screen('layout', style, page);
};

export const FilesChanged = { render: layout('files') };
export const ConversationTab = { render: layout('conversation') };
