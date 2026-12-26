// The toolbar popup, its own files in a frame. The theme follows the toolbar.
import { extensionPage, inPage } from './extension-page.ts';

export default { title: 'Popup' };

const popup = (options?: object) => ({
  loaders: [async () => { await import('../extension/lib/protocol.js' as string); return {}; }],
  render: (args: unknown, { globals }: { globals: Record<string, string> }) => extensionPage('popup/popup.html', { width: '300px', height: 260, theme: globals.theme, ...options })
});

export const On = { ...popup(), parameters: { sections: ['pop-row', 'status', 'actions', 'pop-feedback'] } };
export const NotAgreed = { ...popup({ stored: { 'prr.consent': null, 'prr.consent.ai': null } }), parameters: { sections: ['consent'] } };
export const Unsent = { ...popup({ stored: { badge: '2' } }), parameters: { sections: ['unsent'] } };
export const Off = popup({ stored: { 'prr.enabled': false } });
export const NoHelper = { ...popup({ helper: 'missing' }), parameters: { sections: ['problem'] } };
export const DifferentVersion = popup({ helper: 'old' });
export const AiConnected = popup({ ai: { said: { state: 'ready' } } });
export const AiNotSetUp = { ...popup({ ai: { said: { state: 'none' } } }), parameters: { sections: ['your-ai'] } };
export const AiSetupDismissed = popup({ ai: { said: { state: 'none' } }, stored: { 'prr.ai.setupDismissed': true } });
export const SignedOut = popup({ helper: 'signed-out' });
export const PanelDidNotOpen = { ...popup({ panelFails: true }), play: inPage(async (page) => page.getElementById('open-panel')!.click()) };
