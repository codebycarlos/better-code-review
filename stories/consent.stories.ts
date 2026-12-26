// The consent page, its own files in a frame. The theme follows the computer, as the page does.
import { extensionPage } from './extension-page.ts';

export default { title: 'Consent' };

const consent = (stored?: Record<string, unknown>) => ({
  loaders: [async () => { await import('../extension/lib/protocol.js' as string); return {}; }],
  render: (args: unknown, { globals }: { globals: Record<string, string> }) => extensionPage('consent/consent.html', { width: '100%', height: 700, theme: globals.theme, stored })
});

export const BeforeYouAgree = consent({ 'prr.consent': null, 'prr.consent.ai': null });
export const SwitchedOff = consent({ 'prr.enabled': false });
