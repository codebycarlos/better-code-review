// The tracker alone, in a stand-in for the 52px row it sits in on Files changed. It moves when pressed, as it does there.
import { seen } from './seen.ts';

export default { title: '5a/4 Tracker', parameters: { ui: ['tracker'] } };

const COMMENTS: [string, number, string][] = [
  ['src/basket.ts', 42, 'This total ignores the discount when the basket is empty. Could we return 0 early?'],
  ['src/delivery.ts', 17, 'This will be a day out near midnight, because it uses local time. Could we store the date in UTC?'],
  ['src/voucher.ts', 9, 'An expired voucher still passes this check.']
];
type Status = PrrTrackStatus | null;
const comments = (n: number, marked: Status[] = [], more: object = {}): PrrTrackerComment[] => Array.from({ length: n }, (_, i) => {
  const [path, line, text] = COMMENTS[i % COMMENTS.length]!;
  return { author: 'you', when: '3 minutes ago', path, line: line + i, text, status: marked[i] || null, ...more };
});
const files = (n: number, viewed: number): PrrTrackerFile[] => Array.from({ length: n }, (_, i) => ({ path: 'src/cart/part-' + (i + 1) + '.ts', state: i < viewed ? 'viewed' : i === viewed + 1 ? 'changed' : 'unviewed', additions: 48 + i, deletions: 17, comments: i % 3 }));
const MARKED: Status[] = ['improve', 'ready', 'improve', 'ready'];

function row(data: PrrTrackerData) {
  const { el } = self.PRRUI.kit;
  // the bar picks the size; here a narrow window does
  let now: PrrTrackerData = { size: innerWidth < 600 ? 'mini' : 'full', ...data };
  const made = self.PRRUI.tracker.build(now, {
    go: (at, { mode }) => { now = { ...now, [mode]: { ...now[mode]!, at } }; made.update(now); },
    mode: (mode) => { now = { ...now, mode }; made.update(now); }
  });
  return el('div', { style: 'display: flex; align-items: center; justify-content: center; box-sizing: border-box; height: 52px; margin-bottom: 240px; background: var(--bgColor-default); border-bottom: 1px solid var(--borderColor-muted)' }, made.root);
}
const story = (data: Partial<PrrTrackerData>) => ({ render: () => row({ mode: 'comments', files: { items: files(23, 5), at: 6 }, comments: { set: 'pending', items: comments(20, MARKED), at: 2 }, ...data }) });
const focus = (nth: number) => async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  await seen(canvasElement, '.prr-track-cell');
  const cell = canvasElement.querySelectorAll<HTMLElement>('.prr-track-cell')[nth]!;
  cell.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
  await seen(canvasElement, '.prr-track-card');
};
const press = async ({ canvasElement }: { canvasElement: HTMLElement }) => { ((await seen(canvasElement, '.prr-track-cell')) as HTMLElement).click(); };

export const PendingComments = story({});
export const CommentPreview = { ...story({}), play: focus(2) };
export const FilesViewed = story({ mode: 'files' });
export const FilePreview = { ...story({ mode: 'files' }), play: focus(7) };
export const AllReady = story({ comments: { set: 'pending', items: comments(4, ['ready', 'ready', 'ready', 'ready']), at: 3 } });
export const OneComment = story({ comments: { set: 'pending', items: comments(1), at: -1 } });
export const EightyComments = story({ comments: { set: 'pending', items: comments(80, [...Array(9).fill('ready'), ...MARKED]), at: 10 } });
export const EightyCommentsList = { ...EightyComments, play: press };
export const CommentsToAddress = { ...story({ comments: { set: 'address', items: comments(8, ['resolved', 'addressed', 'open', 'open'], { author: 'sam-k' }), at: 2 } }) };
export const AllAddressed = story({ comments: { set: 'address', items: comments(4, ['resolved', 'addressed', 'addressed', 'resolved'], { author: 'sam-k' }), at: 3 } });
export const NewReply = { ...story({ comments: { set: 'look', items: comments(6, ['resolved', 'addressed', 'open'], { newReply: true }), at: 1 } }), play: focus(1) };
export const NoComments = story({ comments: { set: 'pending', items: [], at: -1 } });
export const FilesNotKnown = story({ files: null });
export const Loading = story({ files: null, comments: null, loading: true });
export const EverySize = { render: () => self.PRRUI.kit.el('div', {}, ...(innerWidth < 600 ? self.PRRUI.tracker.SIZES.slice(-3) : self.PRRUI.tracker.SIZES).map((size) => {
  const one = row({ mode: 'comments', size, files: { items: files(23, 5), at: 6 }, comments: { set: 'pending', items: comments(20, MARKED), at: 2 } });
  one.style.marginBottom = '0';
  return one;
})) };
export const Dark = { ...CommentPreview, globals: { theme: 'dark' } };
