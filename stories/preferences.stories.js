// The Preferences page, its own files in a frame. The theme follows the toolbar.
import { extensionPage } from './extension-page.js';

export default { title: 'Preferences' };

const preferences = (options) => ({
  loaders: [async () => { await import('../extension/lib/protocol.js'); return {}; }],
  render: (args, { globals }) => extensionPage('options/options.html', { width: '100%', height: 1200, theme: globals.theme, ...options })
});

export const Ready = preferences();
export const NoHelper = preferences({ helper: 'missing' });
export const DifferentVersion = preferences({ helper: 'old' });

// The "Your AI" row, open, in each of its states
const yourAi = (ai) => preferences({ ai });
const ready = { state: 'ready', id: 'claude', name: 'Claude', version: '1.0.0', jobs: ['review', 'reviews', 'stop', 'improve', 'ask', 'reply', 'check', 'walkthrough'] };

export const YourAiNone = yourAi({});
export const YourAiConnecting = yourAi({ name: 'Claude', press: true, hold: true });
export const YourAiConnected = yourAi({ said: ready });
// Chrome draws the list of names itself, so this shows another one picked while the first is connected
export const YourAiChoosingAnother = yourAi({ said: ready, name: 'Codex' });
export const YourAiNotAllowed = yourAi({ name: 'Claude', press: true, refused: true });
export const YourAiNotFound = yourAi({ said: { state: 'missing', id: 'codex' } });
export const YourAiWrongVersion = yourAi({ said: { state: 'version', id: 'codex', detail: 'The versions do not match. Update the provider or the extension.' } });
export const YourAiNotAnswering = yourAi({ said: { state: 'timeout', id: 'claude', detail: 'The AI did not answer in time. Try again.' } });
