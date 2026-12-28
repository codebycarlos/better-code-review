// The extension's own files, in the order a later manifest would load them.
import '../extension/ui/kit.js';
import '../extension/ui/markdown.js';
import '../extension/ui/menu.js';
import '../extension/ui/notice.js';
import '../extension/ui/copy-prompt.js';
import '../extension/ui/set-status.js';
import '../extension/ui/comment-block.js';
import '../extension/ui/textbox.js';
import '../extension/ui/private-note.js';
import '../extension/ui/pr-actions.js';
import '../extension/ui/progress-strip.js';
import '../extension/ui/tracker.js';
import '../extension/ui/submit-check.js';
import '../extension/ui/confirm.js';
import '../extension/ui/ai-panel.js';
import '../extension/ui/reply-panel.js';
import '../extension/ui/checks-list.js';
import '../extension/ui/styles.js';
import '../extension/content/overlay.css';
import '@primer/primitives/dist/css/functional/themes/light.css';
import '@primer/primitives/dist/css/functional/themes/dark.css';
import '@primer/primitives/dist/css/functional/themes/dark-dimmed.css';
import '@primer/primitives/dist/css/functional/themes/light-high-contrast.css';
import '@primer/primitives/dist/css/functional/themes/dark-high-contrast.css';
import '@primer/css/dist/buttons.css';
import '../stories/github.css';

// stories draw the parts straight into the page, so they can be looked at and checked
const styles = document.createElement('style');
styles.textContent = self.PRRUI.styles;
document.head.append(styles);

export default {
  globalTypes: {
    theme: {
      description: 'GitHub theme',
      toolbar: { title: 'Theme', items: [{ value: 'light', title: 'Light' }, { value: 'dark', title: 'Dark' }, { value: 'dimmed', title: 'Dark dimmed' }, { value: 'light-high', title: 'Light high contrast' }, { value: 'dark-high', title: 'Dark high contrast' }], dynamicTitle: true }
    },
    files: {
      description: 'GitHub Files changed page',
      toolbar: { title: 'Files changed', items: [{ value: 'classic', title: 'Classic files' }, { value: 'new', title: 'New files' }], dynamicTitle: true }
    },
    overview: {
      description: 'GitHub Overview preview',
      toolbar: { title: 'Overview', items: [{ value: 'off', title: 'Overview off' }, { value: 'on', title: 'Overview on' }], dynamicTitle: true }
    }
  },
  initialGlobals: { theme: 'light', files: 'classic', overview: 'off' },
  decorators: [(story: () => unknown, context: { globals: Record<string, string> }) => {
    const theme = context.globals.theme;
    const mode = theme.startsWith('light') ? 'light' : 'dark';
    const variants: Record<string, string> = { dimmed: 'dark_dimmed', 'light-high': 'light_high_contrast', 'dark-high': 'dark_high_contrast' };
    const variant = variants[theme] || mode;
    document.documentElement.setAttribute('data-color-mode', mode);
    document.documentElement.setAttribute('data-' + mode + '-theme', variant);
    document.querySelectorAll('[data-prr-confirm], .prr-notice').forEach((node) => node.remove());
    return story();
  }],
  parameters: {
    layout: 'fullscreen',
    options: { storySort: { order: ['New features', 'To approve', '5a', '5b'] } },
    viewport: { options: {
      wide: { name: '1280 wide', styles: { width: '1280px', height: '800px' } },
      narrow: { name: '400 wide', styles: { width: '400px', height: '800px' } }
    } }
  }
};
