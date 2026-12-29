import { screen, el, product } from './page.ts';
import base from '../extension/ui/base.css?inline';

export default { title: '5a/8 Notifications', parameters: { ui: ['banner', 'notice'] } };

const load = async () => {
  await import('../extension/ui/kit.js' as string);
  await import('../extension/ui/notice.js' as string);
  await import('../extension/ui/banner.js' as string);
  return {};
};
// the extension's own pages have their styles from base.css, so these draw a section of one
const section = (label: string) => () => {
  const button = el('button', { type: 'button', class: 'prrui-btn' }, label);
  const panel = el('div', { style: 'display:flex;flex-direction:column;align-items:flex-start;gap:12px;max-width:440px;padding:16px' }, button);
  return el('div', {}, el('style', {}, base), panel);
};
const act = (run: (button: HTMLElement, place: HTMLElement) => void) => ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const button = canvasElement.querySelector('button')!;
  run(button, button.parentElement!);
};
const banner = (words: string, tone: 'success' | 'error' | 'info') => ({
  loaders: [load], render: section('Save'), play: act((button, place) => self.PRRUI.banner.show(words, tone, place))
});

export const Success = banner('All data deleted.', 'success');
export const Error = banner('Could not delete your data. Try again.', 'error');
export const Info = banner('Default text restored. Select Save to use it.', 'info');
export const ButtonConfirmation = { loaders: [load], render: section('Copy command'), play: act((button, place) => self.PRRUI.banner.done(button, 'Copied', place)) };

// the notice an old tab shows once the extension has been updated under it
export const ExtensionUpdated = {
  loaders: [async () => { await product();
    const PRR = self.PRR as any, isOff = PRR.isOff;
    delete PRR.isOff;                       // off.js skips a page that already has it
    await import('../extension/lib/off.js' as string);
    PRR.isOff = isOff;
    return {}; }],
  render: () => screen('notifications', el('button', { type: 'button', class: 'prr-stale' }, 'Press any extension button')),
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const S = (self as any).PRR_SWITCH, gone = S.gone;
    S.gone = () => true;
    canvasElement.querySelector<HTMLElement>('.prr-stale')!.click();
    S.gone = gone;
  }
};
