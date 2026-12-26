import { screen, el } from './page.ts';

export default { title: '5a/8 The extension on a saved page' };

export const FilesChanged = { render: () => screen('real-page', el('iframe', { class: 'gh-frame', src: 'pages/frame.html', title: 'The extension running on a saved, invented pull request' })) };
