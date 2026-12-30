// The Preferences page, its own files in a frame. The theme follows the toolbar.
// parameters.sections names the parts of the page a story shows, and parameters.says the line it ends on.
import { extensionPage, inPage } from './extension-page.ts';

import { saidYes } from './live.ts';
export default { title: 'Preferences' };

const preferences = (options: object = {}, more: object = {}) => ({
  loaders: [async () => { await import('../extension/lib/protocol.js' as string); return {}; }],
  render: (args: unknown, { globals }: { globals: Record<string, string> }) => extensionPage('options/options.html', { width: '100%', height: 1200, theme: globals.theme, ...options }),
  ...more
});

// one section of the page, scrolled to
const row = (name: string, options?: object, act?: (page: Document, view: any) => unknown) => preferences(options, {
  parameters: { sections: ['h-' + name] },
  play: inPage(async (page: Document, view: any) => {
    const heading = page.getElementById('h-' + name);
    const fold = heading!.closest('details');
    if (fold) fold.open = true;
    if (act) await act(page, view);
    heading!.scrollIntoView();
  })
});

export const Ready = preferences({ height: 2500 }, { parameters: { sections: ['g-general', 'g-helper', 'g-ai', 'g-data', 'opt-feedback', 'report-bug'] }, play: inPage(() => {}) });
export const NoHelper = preferences({ helper: 'missing' });
export const DifferentVersion = preferences({ helper: 'old' });
export const HelperNotInstalled = row('helper', { helper: 'missing' });
export const HelperNoDownloadYet = row('helper', { helper: 'missing', release: 'no' });
export const HelperDownloadNotKnown = row('helper', { helper: 'missing', release: 'unknown' });
const chooseAi = (id: string) => (page: Document) => page.getElementById('helper-ai-' + id)!.click();
export const HelperWithAnotherAi = row('helper', { helper: 'missing' }, chooseAi('other'));
export const HelperWithNoAi = row('helper', { helper: 'missing' }, chooseAi('none'));
export const HelperJustInstalled = row('helper', { helper: 'arrives' }, (page: Document) => {
  page.documentElement.dataset.helperThere = 'yes';
  page.getElementById('recheck')!.click();
});
export const HelperNeedsUpdate = row('helper', { helper: 'behind' });
export const HelperNeedsUpdateNoDownloadYet = row('helper', { helper: 'behind', release: 'no' });
export const HelperForAnotherCopy = row('helper', { helper: 'other-copy' });
export const HelperOnWindows = row('helper', { helper: 'windows' });
export const SignedOut = preferences({ helper: 'signed-out' }, { parameters: { sections: ['helper-warn'] } });
export const NotAgreed = preferences({ stored: { 'prr.consent': null, 'prr.consent.ai': null } }, { parameters: { sections: ['off-note'] } });
export const NoReviewer = preferences({ helper: 'no-reviewer' }, { parameters: { sections: ['setup'] } });

export const YourAi = preferences({ ai: { said: { state: 'ready', name: 'Claude', version: '1.0.0', jobs: ['review'] } } }, { parameters: { sections: ['h-ai'] } });
export const Prompt = row('prompt-review');
export const Prompts = preferences({ height: 2500 }, { parameters: { sections: ['g-prompts'] }, play: inPage(() => {}) });
export const PromptCopy = row('prompt-bulk-marked');
export const PromptSentToAi = row('prompt-draft-reply');
export const PromptChanged = row('prompt-draft-reply', { stored: { 'prr.settings': { prompts: { 'draft-reply': 'Draft a short reply.\n\n{{comments}}' } } } });
export const PromptRefused = row('prompt-review', {}, (page: Document, view: any) => type(page, view, 'prompt-review', 'Review this pull request.'));
export const Features = row('features');
export const FeaturesPartlyOffered = row('features', { ai: { said: { state: 'ready', id: 'my_ai', name: 'My agent', version: '1.0.0', jobs: ['improve', 'reply'] } } });
export const FeaturesNoneOffered = row('features', { ai: { said: { state: 'ready', id: 'my_ai', name: 'My agent', version: '1.0.0', jobs: ['review'] } } });
export const FeaturesAiNotAnswering = row('features', { ai: { said: { state: 'timeout', id: 'claude', detail: 'The agent did not answer in time. Try again.' } } });
export const GitHubButtons = row('github');
export const Editor = row('editor');
export const Helper = row('helper');
export const HelperAiConnected = row('helper', { ai: { said: { state: 'ready', id: 'claude', name: 'Claude Code', version: '1.0.0', jobs: ['improve'] } } });
export const HelperSignedOut = row('helper', { helper: 'signed-out' });
export const HelperNoGh = row('helper', { helper: 'no-gh' });
export const HelperNoAi = row('helper', { helper: 'no-ai' });
export const HelperChecking = preferences({ helper: 'silent' }, { parameters: { sections: ['h-helper'] } });
export const HelperCheckedAgain = row('helper', {}, (page: Document) => page.getElementById('recheck')!.click());
export const Tour = row('tour');

const type = (page: Document, view: any, id: string, value: string) => { const field = page.getElementById(id) as HTMLInputElement; field.value = value; field.dispatchEvent(new view.Event('input', { bubbles: true })); };
export const EditorLinkRefused = row('editor', {}, (page: Document, view: any) => {
  const select = page.getElementById('editor') as HTMLSelectElement;
  select.value = 'custom';
  select.dispatchEvent(new view.Event('change', { bubbles: true }));
  type(page, view, 'link', 'myeditor://open');
  page.getElementById('editor-save')!.click();
});

export const YourData = row('data');
// The "Your agent adapter" row, open, in each of its states
const yourAi = (ai: object) => preferences({ ai });
const ready = { state: 'ready', id: 'claude', name: 'Claude', version: '1.0.0', jobs: ['review', 'reviews', 'stop', 'improve', 'reply', 'check'] };

const choose = (page: Document, id: string) => { const list = page.getElementById('ai-kind') as HTMLSelectElement; list.value = id; list.dispatchEvent(new (page.defaultView as any).Event('change', { bubbles: true })); };

export const YourAiNone = yourAi({});
export const YourAiOther = row('ai', { ai: {} }, (page: Document) => { choose(page, 'other'); });
export const YourAiOtherPromptCopied = row('ai', { ai: {} }, (page: Document) => { choose(page, 'other'); page.getElementById('ai-prompt')!.click(); });
export const YourAiConnecting = yourAi({ name: 'Claude', press: true, hold: true });
export const YourAiConnected = yourAi({ said: ready });
// Chrome draws the list of names itself, so this shows another one picked while the first is connected
export const YourAiChoosingAnother = yourAi({ said: ready, name: 'my_ai' });
export const YourAiNotAllowed = yourAi({ name: 'Claude', press: true, refused: true });
export const YourAiNotFound = yourAi({ said: { state: 'missing', id: 'claude' } });
export const YourAiWrongVersion = yourAi({ said: { state: 'version', id: 'claude', detail: 'Update your agent connection or the extension, so that they match.' } });
export const YourAiNotAnswering = yourAi({ said: { state: 'timeout', id: 'claude', detail: 'The agent did not answer in time. Try again.' } });

// what the helper answers when it cannot do what was asked
const fails = (name: string, host: object, id: string) => row(name, { host }, async (page: Document) => {
  while (page.getElementById('helper-card')!.hidden) await new Promise((next) => setTimeout(next, 50));
  page.getElementById(id)!.click();
});
export const LogWouldNotOpen = fails('helper', { log_file: '/home/you/.better-code-review/helper.log', opened: false, path: '/home/you/.better-code-review/helper.log' }, 'open-logs');
export const ReviewsFolderNotSaved = fails('helper', { log_file: '/home/you/.better-code-review/helper.log', saved: false }, 'reviews-default');
export const DataNotDeleted = row('data', { host: { deleted: false } }, async (page: Document, view: Window) => {
  while (page.getElementById('helper-card')!.hidden) await new Promise((next) => setTimeout(next, 50));
  await saidYes((view as typeof window & { PRRUI: { confirm: Parameters<typeof saidYes>[0] } }).PRRUI.confirm, () => page.getElementById('delete-data')!.click());
});
