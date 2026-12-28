import { screen, comment, file, handlers } from './page.ts';

export default { title: '5a/3 Private note', parameters: { ui: ['private-note', 'textbox', 'markdown'] } };
const UI = self.PRRUI;

const at = (data: any, on: object = {}) => () => {
  const note = UI.privateNote.build(data, { ...handlers, ...on } as unknown as PrrNoteOn).root;
  return screen('private-note', file('src/cart/total.ts', comment({ under: () => note })));
};

export const WithCopyPrompt = { render: at({ text: '', copy: true }) };
export const Closed = { render: () => screen('private-note', file('src/cart/total.ts', comment({ under: () => UI.privateNote.line({}, { edit() {} }) }))) };
const line = (data: any) => () => screen('private-note', file('src/cart/total.ts', comment({ under: () => UI.privateNote.line(data, { edit() {} }) })));
export const Saved = { render: line({ text: 'Ask in the call whether an empty cart can reach this.\nCheck the discount path too.' }) };
export const LongNote = { render: line({ text: 'https://example.com/' + 'a'.repeat(120) + '\n' + 'Another line.\n'.repeat(10) }) };
export const NotSaved = { render: line({ unsaved: true, text: 'Ask in the call whether an empty cart can reach this.' }) };
export const Empty = { render: at({ text: '' }) };
export const Filled = { render: at({ text: 'Ask in the call whether an empty cart can reach this.' }) };
export const SaveFailed = { render: at({ text: 'Ask in the call whether an empty cart can reach this.', error: true }) };
