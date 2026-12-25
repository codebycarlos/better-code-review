// The toolbar popup, its own files in a frame. The theme follows the toolbar.
import { extensionPage } from './extension-page.js';

export default { title: 'Popup' };

const popup = (options) => ({
  loaders: [async () => { await import('../extension/lib/protocol.js'); return {}; }],
  render: (args, { globals }) => extensionPage('popup/popup.html', { width: '300px', height: 260, theme: globals.theme, ...options })
});

export const On = popup();
export const Off = popup({ stored: { 'prr.enabled': false } });
export const NoHelper = popup({ helper: 'missing' });
export const DifferentVersion = popup({ helper: 'old' });
export const AiConnected = popup({ ai: { said: { state: 'ready' } } });
export const SignedOut = popup({ helper: 'signed-out' });
