// The consent page, its own files in a frame. The theme follows the computer, as the page does.
import { extensionPage } from './extension-page.js';

export default { title: 'Consent' };

const consent = (stored) => ({
  loaders: [async () => { await import('../extension/lib/protocol.js'); return {}; }],
  render: (args, { globals }) => extensionPage('consent/consent.html', { width: '100%', height: 700, theme: globals.theme, stored })
});

export const BeforeYouAgree = consent({ 'prr.consent': null, 'prr.consent.ai': null });
export const SwitchedOff = consent({ 'prr.enabled': false });
