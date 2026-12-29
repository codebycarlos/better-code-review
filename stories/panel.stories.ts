// The whole side panel page, its own files in a frame: the head, what needs putting right, the lists and the foot.
import { extensionPage } from './extension-page.ts';

export default { title: 'Side panel page' };

const panel = (options?: object) => ({
  loaders: [async () => { await import('../extension/lib/protocol.js' as string); return {}; }],
  render: (args: unknown, { globals }: { globals: Record<string, string> }) => extensionPage('panel/panel.html', { width: '360px', height: 520, theme: globals.theme, ...options })
});
const unsent = { 'prr.login': 'sam', 'prr.seen.sam acme/widgets#42': { schema: 1, login: 'sam', owner: 'acme', repo: 'widgets', pr: '42', title: 'Keep the cart total right', pending: 2, ids: [], kept: 0, seen: Date.now() } };

export const On = { ...panel(), parameters: { sections: ['prr-head', 'status', 'reviews', 'inbox', 'prr-agent', 'prr-foot'] } };
export const NotAgreed = { ...panel({ stored: { 'prr.consent': null, 'prr.consent.ai': null } }), parameters: { sections: ['consent'] } };
export const NotSubmitted = panel({ stored: unsent });
export const NotSubmittedNoHelper = panel({ helper: 'missing', stored: unsent });
export const Tour = { ...panel({ stored: { 'prr.tour': 'due' }, height: 820 }), parameters: { sections: ['tour'] } };
export const Off = panel({ stored: { 'prr.enabled': false } });
export const NoHelper = { ...panel({ helper: 'missing' }), parameters: { sections: ['problem'] } };
export const NoHelperOfferDismissed = panel({ helper: 'missing', stored: { 'prr.ai.setupDismissed': true } });
export const DifferentVersion = panel({ helper: 'old' });
export const AiConnected = panel({ ai: { said: { state: 'ready' } } });
export const AiNotSetUp = { ...panel({ ai: { said: { state: 'none' } } }), parameters: { sections: ['your-ai'] } };
export const AiSetupDismissed = panel({ ai: { said: { state: 'none' } }, stored: { 'prr.ai.setupDismissed': true } });
export const SignedOut = panel({ helper: 'signed-out' });
