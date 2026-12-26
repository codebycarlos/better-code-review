// The Preferences page, its own files in a frame. The theme follows the toolbar.
// parameters.sections names the parts of the page a story shows, and parameters.says the line it ends on.
import { extensionPage, inPage } from './extension-page.js';

export default { title: 'Preferences' };

const preferences = (options = {}, more = {}) => ({
  loaders: [async () => { await import('../extension/lib/protocol.js'); return {}; }],
  render: (args, { globals }) => extensionPage('options/options.html', { width: '100%', height: 1200, theme: globals.theme, ...options }),
  ...more
});

// a row of the list, opened
const row = (name, options, act) => preferences(options, {
  parameters: { sections: ['h-' + name] },
  play: inPage(async (page, view) => {
    const group = page.getElementById('h-' + name).closest('details');
    if (group) group.open = true;
    const head = page.getElementById('h-' + name).closest('button');
    if (head.getAttribute('aria-expanded') !== 'true') head.click();
    if (act) await act(page, view);
    head.scrollIntoView();
  })
});

export const Ready = preferences({}, { parameters: { sections: ['opt-feedback', 'report-bug'] }, play: inPage(() => {}) });
export const NoHelper = preferences({ helper: 'missing' });
export const DifferentVersion = preferences({ helper: 'old' });
export const SwitchedOff = preferences({ stored: { 'prr.enabled': false } }, { parameters: { sections: ['off-note'] } });
export const NoReviewer = preferences({ helper: 'no-reviewer' }, { parameters: { sections: ['setup'] } });
export const BrokenAnswerCommand = preferences({ host: { answer_command: 'broken' } }, { parameters: { sections: ['setup-broken'] } });
export const NoAnswerCommand = preferences({ host: { answer_command: 'missing' } }, { parameters: { sections: ['setup-answer'] } });
export const AnswerCommandWithTools = preferences({ host: { answer_open_tools: true } }, { parameters: { sections: ['answer-warning'] } });

export const YourAi = preferences({ ai: { said: { state: 'ready' } } }, { parameters: { sections: ['h-ai'] } });
export const Prompt = row('prompt');
export const Conventions = row('conventions', { host: { repos: [{ repo: 'acme/widgets', state: 'used', count: 12, created_at: new Date(Date.now() - 2 * 86400000).toISOString() }, { repo: 'acme/gadgets', state: 'none' }] } });
export const Sounds = row('sounds');
export const Features = row('features');
export const Editor = row('editor');
export const Folders = row('folder', { stored: { 'prr.settings': { folders: { 'acme/widgets': '/home/you/code/widgets' } } } });
export const Helper = row('helper');

const type = (page, view, id, value) => { const field = page.getElementById(id); field.value = value; field.dispatchEvent(new view.Event('input', { bubbles: true })); };
export const EditorLinkRefused = row('editor', {}, (page, view) => {
  const select = page.getElementById('editor');
  select.value = 'custom';
  select.dispatchEvent(new view.Event('change', { bubbles: true }));
  type(page, view, 'link', 'myeditor://open');
  page.getElementById('editor-save').click();
});
export const FolderRefused = row('folder', {}, (page, view) => {
  type(page, view, 'new-repo', 'widgets');
  type(page, view, 'new-folder', '/home/you/code/widgets');
  page.getElementById('folder-save').click();
});

export const YourData = row('data');
export const Exported = row('data', {}, (page) => page.getElementById('export').click());

const bring = (name, says, file) => ({
  ...row('data', {}, async (page, view) => {
    const input = page.getElementById('import-file');
    const data = new view.DataTransfer();
    data.items.add(file(view));
    input.files = data.files;
    input.dispatchEvent(new view.Event('change'));
    while (!page.getElementById('data-saved').textContent) await new Promise((next) => setTimeout(next, 50));
  }),
  name,
  parameters: { sections: ['h-data'], says }
});
const json = (value) => (view) => new view.File([typeof value === 'string' ? value : JSON.stringify(value)], 'export.json', { type: 'application/json' });
const saved = (comments) => ({ better_code_review: 1, made_at: '2026-01-05T09:00:00.000Z', settings: {}, comments });

export const Imported = bring('Imported', 'Imported 2 comments.',
  json(saved({ 'acme/widgets#42': { c1: { note: 'Ask about this', updated_at: '2026-01-05T09:00:00.000Z' }, c2: { status: 'addressed', updated_at: '2026-01-05T09:00:00.000Z' } } })));
export const ImportedNothingNew = bring('Imported, nothing new', 'Imported. Nothing on comments was new.', json(saved({})));
export const ImportNotAnExport = bring('Import: not an export', 'This file is not a Better Code Review export.', json('not an export'));
export const ImportTooLarge = bring('Import: too large', 'This file is too large to be a Better Code Review export.',
  (view) => new view.File([new view.Uint8Array(20 * 1024 * 1024 + 1)], 'export.json'));

// The "Your AI" row, open, in each of its states
const yourAi = (ai) => preferences({ ai });
const ready = { state: 'ready', id: 'claude', name: 'Claude', version: '1.0.0', jobs: ['review', 'reviews', 'stop', 'improve', 'ask', 'reply', 'check', 'walkthrough'] };

export const YourAiNone = yourAi({});
export const YourAiOther = row('ai', { ai: {} }, (page) => { page.getElementById('ai-kind-other').click(); });
export const Advanced = row('helper', { helper: 'no-reviewer' }, (page) => { page.getElementById('advanced').open = true; });
export const YourAiConnecting = yourAi({ name: 'Claude', press: true, hold: true });
export const YourAiConnected = yourAi({ said: ready });
// Chrome draws the list of names itself, so this shows another one picked while the first is connected
export const YourAiChoosingAnother = yourAi({ said: ready, name: 'Codex' });
export const YourAiNotAllowed = yourAi({ name: 'Claude', press: true, refused: true });
export const YourAiNotFound = yourAi({ said: { state: 'missing', id: 'codex' } });
export const YourAiWrongVersion = yourAi({ said: { state: 'version', id: 'codex', detail: 'The versions do not match. Update the provider or the extension.' } });
export const YourAiNotAnswering = yourAi({ said: { state: 'timeout', id: 'claude', detail: 'The AI did not answer in time. Try again.' } });
