import { screen, comment, file, handlers } from './page.js';

export default { title: '5a/3 Private note', parameters: { ui: ['private-note', 'textbox'] } };
const UI = self.PRRUI;

const at = (data, on = {}) => () => {
  const note = UI.privateNote.build(data, { ...handlers, ...on }).root;
  return screen('private-note', file('src/cart/total.ts', comment({ under: () => note })));
};

export const Empty = { render: at({ text: '' }) };
export const Filled = { render: at({ text: 'Ask in the call whether an empty cart can reach this.' }) };
export const SaveFailed = { render: at({ text: 'Ask in the call whether an empty cart can reach this.', error: true }) };
