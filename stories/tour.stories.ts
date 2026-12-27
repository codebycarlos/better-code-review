// The side panel tour, a story for each step. The scenes are the real components with invented data.
import base from '../extension/ui/base.css?inline';
import panel from '../extension/panel/panel.css?inline';
import tour from '../extension/panel/tour.css?inline';
import dagre from '../extension/vendor/dagre/dagre.min.js?raw';

const UI_FILES = ['kit', 'markdown', 'styles', 'menu', 'notice', 'textbox', 'copy-prompt', 'set-status', 'comment-block', 'private-note', 'progress-strip', 'submit-check', 'confirm', 'errors',
  'reviewer-state', 'reviewer-row', 'walkthrough-picture', 'walkthrough'];

const load = async () => {
  self.chrome = self.chrome || {};
  self.chrome.runtime = self.chrome.runtime || {};
  self.chrome.runtime.getManifest = self.chrome.runtime.getManifest || (() => ({ version: '0' }));
  await import('../extension/lib/protocol.js' as string);
  await import('../extension/lib/render.js' as string);
  await import('../extension/lib/inbox.js' as string);
  // The library declares a script-level var, which a module import would keep to itself
  (self as unknown as { dagre: unknown }).dagre = new Function(dagre + '\nreturn dagre;')();
  for (const name of UI_FILES) await import(/* @vite-ignore */ '../extension/ui/' + name + '.js');
  await import('../extension/panel/reviews.js' as string);
  await import('../extension/panel/inbox.js' as string);
  await import('../extension/panel/tour.js' as string);
  return {};
};

export default { title: 'Side panel/Tour', loaders: [load], parameters: { sections: ['tour'] } };

let shown: { destroy(): void } | null = null;
const step = (start: number) => () => {
  shown?.destroy();
  const root = document.createElement('div');
  root.style.cssText = 'max-width:400px';
  const style = document.createElement('style');
  style.setAttribute('data-prr-tour-css', '');
  style.textContent = base + panel + tour;
  const main = document.createElement('main');
  main.className = 'prr-main';
  const box = document.createElement('div');
  box.id = 'tour';
  main.append(box);
  root.append(style, main);
  shown = self.PRRUI.tour.mount(box, { end: () => {}, start });
  return root;
};

export const FindYourNextReview = { render: step(0) };
export const RunAnAiReview = { render: step(1) };
export const CheckEachComment = { render: step(2) };
export const KeepAPrivateNote = { render: step(3) };
export const WorkThroughTheRest = { render: step(4) };
export const GetAWalkthrough = { render: step(5) };
export const SubmitWhenYouAreReady = { render: step(6) };
