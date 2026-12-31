import { screen, comment, file, thread, el, press } from './page.ts';
import type { CommentOptions } from './page.ts';

export default { title: '5a/1 Comment blocks', parameters: { ui: ['comment-block', 'set-status', 'copy-prompt', 'markdown', 'menu', 'annotate'] } };

const one = (options: CommentOptions, path = 'src/cart/total.ts') => () => screen('comment', file(path, comment(options)));
const DOTS = '[aria-label="Comment actions"]';
const COPY = '.prr-agent-button';
const ITEM = '.prr-agent-run';
const STATUS = '.prr-actions > .prr-anchor:last-child button';
const LONG = ["When a lookup finds nothing, return at once. Don't nest the rest in an if, or force the type with `!`:", '',
  '- An item can leave the cart between two renders.', '- A discount can expire while the page is open.',
  '- A price list loads after the first paint.', '', 'Return early, or show the empty state. Do not fall back to zero: a total of zero looks right and is wrong.', '',
  '```', 'const item = cart.find(id);', 'if (!item) return;', '```', '', 'The same holds for `get` on a map.', '', 'Tests cover the empty case.', '', 'See the cart guide.'].join('\n');

export const YourPendingAiComment = { render: one({}) };
export const HighNumber = { render: one({ number: 128 }) };
export const NoNumber = { render: one({ number: null }) };
export const NumberNarrow = { globals: { viewport: { value: 'narrow' } }, render: one({ number: 128 }) };
export const NumberDark = { globals: { theme: 'dark' }, render: one({}) };
export const Nitpick = { render: one({ nitpick: true }) };
export const ConventionOpen = { render: one({}), play: press('.prr-convention button') };
export const ConventionWithALongExplanation = { render: one({ convention: { title: 'Return early on missing values', text: LONG } }) };
export const ConventionWithNoExplanation = { render: one({ convention: { title: 'Return early on missing values', text: '' } }) };
export const YourTypedComment = { render: one({ aiReview: false, convention: null, body: 'Could this use the helper we already have?' }) };
export const CopyPromptOnYourComment = { render: one({}), play: press(COPY) };
// the buttons together, with an agent connected
const buttons = one({ ai: { improve: true }, status: 'improve', request: '- "the next line reads its price": Say which line, and what to check first.' });
export const ButtonsCopyPrompt = { render: buttons, play: press(COPY) };
export const WithAgent = { render: one({ kind: 'waiting', ownPullRequest: false, agent: 'Claude' }), play: press(COPY) };
export const Copied = { render: one({}), play: press(COPY, ITEM) };
export const CopyFailed = { render: one({ copy: false }), play: press(COPY, ITEM) };
export const SetStatusMenu = { render: one({}), play: press(STATUS) };
export const StatusImprove = { render: one({ status: 'improve' }) };
export const StatusReady = { render: one({ status: 'ready' }) };
export const ThreeDots = { render: one({}), play: press(DOTS) };
export const CommentOnNoFile = { render: one({ file: false, convention: null }, ''), play: press(DOTS) };
export const WaitingOnYourPullRequest = { render: one({ kind: 'waiting', ownPullRequest: true, when: '2 hours ago' }) };
export const WaitingOnYourPullRequestCopyPrompt = { render: one({ kind: 'waiting', ownPullRequest: true, when: '2 hours ago' }), play: press(COPY) };
export const WaitingOnColleaguesPullRequest = { render: one({ kind: 'waiting', aiReview: false, convention: null, when: '2 hours ago', body: 'I kept this as it was, the caller checks it.' }), play: press(COPY) };
export const ThreeDotsOnSomeoneElses = { render: one({ kind: 'waiting', ownPullRequest: true }), play: press(DOTS) };
export const YourPostedComment = { render: one({ kind: 'posted', when: 'yesterday' }) };
export const NothingAdded = { render: () => screen('comment-quiet',
  el('p', { class: 'prr-muted' }, 'Resolved, or you spoke last'), file('src/cart/total.ts', comment({ kind: 'quiet', author: 'sam-k' }), comment({ kind: 'quiet', author: 'sam-k', aiReview: false, convention: null, body: 'Done in the last commit.' })),
  el('p', { class: 'prr-muted' }, 'A status bot'), file('', comment({ kind: 'quiet', author: 'ci-status', aiReview: false, convention: null, file: false, body: 'All checks have passed.' }))) };

const talk = (options: CommentOptions & { resolve?: boolean; reply?: boolean }) => () => screen('comment-thread', file('src/cart/total.ts', thread([comment({ kind: 'posted', when: 'yesterday', ...options }),
  comment({ kind: 'quiet', author: 'sam-k', aiReview: false, convention: null, body: 'Done in the last commit.' })], options)));
export const ThreadWithResolveConversation = { render: talk({ resolve: true, status: 'addressed' }) };
export const ThreadWithoutResolveConversation = { render: talk({ resolve: false }) };

// someone else's comment: the thread as Files changed draws it, with its Reply row and Resolve conversation
const theirs = (options: CommentOptions & { resolve?: boolean; reply?: boolean }) => () => screen('comment-theirs', file('src/cart/total.ts',
  thread([comment({ kind: 'waiting', ownPullRequest: true, aiReview: false, convention: null, when: '2 hours ago', ...options })], options)));
const narrow = { globals: { viewport: { value: 'narrow' } } };
export const OthersComment = { render: theirs({}) };
export const OthersCommentWithReply = { render: theirs({ reply: true }) };
export const OthersCommentWithReplyAndResolve = { render: theirs({ reply: true, resolve: true }) };
export const OthersCommentWithAgent = { render: theirs({ reply: true, resolve: true, agent: 'Claude' }), play: press(COPY) };
export const OthersCommentResolved = { render: theirs({ kind: 'quiet', reply: true, resolve: true }) };
export const OthersCommentNarrow = { ...narrow, render: theirs({ reply: true, resolve: true }) };
export const OthersCommentDark = { globals: { theme: 'dark' }, render: theirs({ reply: true, resolve: true }) };
export const YourPendingCommentInAThread = { render: talk({ kind: 'pending', reply: true, resolve: true }) };
export const ResolvedThread = { render: talk({ kind: 'quiet', reply: true, resolve: true }) };
export const ThreadNarrow = { ...narrow, render: talk({ reply: true, resolve: true }) };
export const ThreadDark = { globals: { theme: 'dark' }, render: talk({ reply: true, resolve: true }) };
