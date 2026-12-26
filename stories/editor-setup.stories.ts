// The window asked the first time a file is opened in an editor. parameters.says is the error it shows.
import { screen, comment, file } from './page.ts';

export default { title: '5a/8 Editor setup', parameters: { ui: ['editor-setup', 'confirm'] } };

const UI = self.PRRUI;
const loaders = [async () => { await import('../extension/lib/editor-link.js' as string); await import('../extension/ui/editor-setup.js' as string); return {}; }];
const FOLDER = '/home/you/code/widgets';

// The window only takes a real press of its button, so an error is shown by running its own check.
const ask = (given: object, says?: string) => ({
  loaders,
  render: () => screen('editor', file('src/cart/total.ts', comment({ convention: null }))),
  play: async () => {
    const open = UI.confirm.ask;
    let check = null;
    UI.confirm.ask = (options) => { check = options.check; return open(options); };
    UI.editorSetup.ask({ repo: 'acme/widgets', ...given });
    UI.confirm.ask = open;
    if (says) check!();
  },
  parameters: { says }
});
const custom = (link: string, says?: string) => ask({ editor: 'custom', link, folder: FOLDER }, says);

export const FirstTime = ask({});
export const EditorChosen = ask({ editor: 'zed', folder: FOLDER });
export const CustomLink = custom('myeditor://open?file={path}&line={line}');
export const LinkWithoutAScheme = custom('open {path}', 'Start the link with your editor\'s own name, such as myeditor://');
export const LinkOfTheWrongKind = custom('https://example.com/{path}', 'This kind of link cannot be used. Start it with your editor\'s own name.');
export const LinkWithASpace = custom('myeditor://open {path}', 'The link cannot hold spaces, quotes or backslashes.');
export const LinkWithoutThePath = custom('myeditor://open', 'Put {path} where the file goes.');
export const FolderNotAFullPath = ask({ editor: 'zed', folder: 'code/widgets' }, 'Give the full path of the folder, such as /home/you/code/project.');
export const FolderThatClimbs = ask({ editor: 'zed', folder: '/home/you/../widgets' }, 'This folder path cannot be used.');
