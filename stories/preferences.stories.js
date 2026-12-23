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
