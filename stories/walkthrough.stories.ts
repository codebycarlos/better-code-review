import dagre from '../extension/vendor/dagre/dagre.min.js?raw';
import '../extension/ui/markdown.js';
import '../extension/ui/walkthrough-picture.js';
import '../extension/ui/walkthrough.js';
import { screen } from './page.ts';

const UI = self.PRRUI;
// The library declares a script-level var, which a module import would keep to itself
(self as unknown as { dagre: unknown }).dagre = new Function(dagre + '\nreturn dagre;')();

const line = (mark: string, num: number, text: string) => [mark, num, text];
const total = {
  path: 'src/cart/total.ts', status: 'changed', more: 0, lines: [
    line('@', 1, '@@ -1,3 +1,3 @@'), line(' ', 1, 'export function total(cart: Cart) {'),
    line('-', 2, '  return sum(cart.items.map((i) => find(i).price));'), line('+', 2, '  return sum(cart.items.map((i) => find(i)?.price ?? 0));'), line(' ', 3, '}')
  ]
};
const view = {
  head: '8d31b6a'.padEnd(40, '0'),
  summary: 'The cart total no longer fails when an item has left the shop, and orders over 50 get a discount.',
  ticket: {
    state: 'read', title: 'Totals survive removed items', url: 'https://tickets.example.com/7', answer: '',
    points: [
      { text: 'No error for a removed item.', state: 'met', status: 'Met', change: 1, note: 'A missing item counts as zero' },
      { text: 'The discount is shown.', state: 'partly', status: 'Partly', change: 2, note: '' },
      { text: 'The receipt shows it too.', state: 'missing', status: 'Missing', change: 0, note: '' },
      { text: 'Old orders keep their price.', state: 'unsure', status: 'Unsure', change: 0, note: '' }
    ]
  },
  outOfScope: [{ path: 'docs/cart.md', text: 'Adds a note to the documentation.' },
    { path: 'src/cart/submit.ts', text: 'An empty cart is refused, the button text changes while the order is sent, and the order number is written to the log.' }],
  boxes: [
    { title: 'A missing item no longer breaks the total', before: 'The total failed with an error.', after: 'The item counts as zero.', files: [total], commits: [{ sha: 'a'.repeat(40), title: 'Guard the lookup' }] },
    { title: 'Orders over 50 get a discount', files: [], commits: [] }
  ],
  picture: {
    nodes: [
      { id: 'page', label: 'Cart page', changed: false }, { id: 'sum', label: 'Summary line', changed: true },
      { id: 'total', label: 'Add up the total', changed: true }, { id: 'off', label: 'Work out the discount', changed: true }
    ],
    edges: [{ from: 'page', to: 'sum', label: 'shows' }, { from: 'sum', to: 'total', label: 'asks for' }, { from: 'sum', to: 'off', label: 'asks for' }]
  },
  notRead: []
};

function story(state: object) {
  return () => {
    const parent = document.createElement('div');
    UI.walkthrough.mount(parent as unknown as ShadowRoot).update(Object.assign({ message: '', view: null, stale: false, since: 0, repoUrl: '/acme/widgets', pr: 42, showPicture: true, create() {}, cancel() {} }, state) as unknown as Parameters<PrrWtMounted['update']>[0]);
    return screen('walkthrough', parent);
  };
}

export default { title: '10/Walkthrough', parameters: { ui: ['walkthrough', 'walkthrough-picture'] } };

export const Waiting = { render: story({ phase: 'waiting' }) };
export const Failed = { render: story({ phase: 'failed', message: 'The AI command did not finish.' }) };
export const Finished = { render: story({ phase: 'done', view }) };
export const WithoutPicture = { render: story({ phase: 'done', view, showPicture: false }) };
export const NoTicket = { render: story({ phase: 'done', view: { ...view, ticket: null, outOfScope: [] } }) };
export const FilesNotRead = { render: story({ phase: 'done', view: { ...view, notRead: ['src/generated/big.ts'] } }) };
export const AfterAPush = { render: story({ phase: 'done', view, stale: true, since: 2 }) };
