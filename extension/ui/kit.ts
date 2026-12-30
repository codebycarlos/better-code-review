// Shared pieces of the comment and pull request controls: elements, Octicons and a line that screen readers hear.
// Every builder takes plain data and calls the handlers it is given. Styles are in ui/styles.js.
type PrrChild = Node | string | null | false | undefined;
type PrrAttrs = Record<string, string | number | boolean | null | undefined>;
interface PrrKit {
  el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: PrrAttrs | null, ...children: PrrChild[]): HTMLElementTagNameMap[K];
  icon(name: string): SVGSVGElement;
  button(label: PrrChild, attrs?: PrrAttrs | null, ...variants: ('small' | 'primary' | 'quiet' | 'icon' | 'danger')[]): HTMLButtonElement;
  off(button: HTMLButtonElement, off: boolean): void;
  once<T>(button: HTMLButtonElement, run: () => T | Promise<T>): Promise<T | undefined>;
  announcer(): { node: HTMLSpanElement; say(words: string): void };
  id(stem: string): string;
  returnFocus(target: HTMLElement): void;
  /** Escape puts the tooltip in this .prr-tip-anchor away, hovered or focused, until both have left; held() keeps it away for longer */
  hushTip(anchor: HTMLElement, held?: () => boolean): void;
  tip(part: HTMLElement, name: string, below?: boolean): HTMLSpanElement;
  plural(n: number, one: string, many: string): string;
  /** a pointer or focus reached a tooltip that would show after `wait` ms: true if it should show at once, as another just did */
  tipIn(wait: number, on: Element): boolean;
  tipOut(): void;
  from(url?: string | null, source?: string | null): HTMLElement | null;
  age(created?: string): string;
}
interface PrrUi { kit: PrrKit }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.kit) return;
  const PATHS: Record<string, string[]> = {
    info: ['M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.5 7.75A.75.75 0 0 1 7.25 7h1a.75.75 0 0 1 .75.75v2.75h.25a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5h.25v-2h-.25a.75.75 0 0 1-.75-.75ZM8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z'],
    sync: ['M1.705 8.005a.75.75 0 0 1 .834.656 5.5 5.5 0 0 0 9.592 2.97l-1.204-1.204a.25.25 0 0 1 .177-.427h3.646a.25.25 0 0 1 .25.25v3.646a.25.25 0 0 1-.427.177l-1.38-1.38A7.002 7.002 0 0 1 1.05 8.84a.75.75 0 0 1 .656-.834ZM8 2.5a5.487 5.487 0 0 0-4.131 1.869l1.204 1.204A.25.25 0 0 1 4.896 6H1.25A.25.25 0 0 1 1 5.75V2.104a.25.25 0 0 1 .427-.177l1.38 1.38A7.002 7.002 0 0 1 14.95 7.16a.75.75 0 0 1-1.49.178A5.5 5.5 0 0 0 8 2.5Z'],
    hubot: ['M0 8a8 8 0 0 1 16 0v5.25a.75.75 0 0 1-1.5 0V8a6.5 6.5 0 1 0-13 0v5.25a.75.75 0 0 1-1.5 0Zm3-1.25C3 5.784 3.784 5 4.75 5h6.5c.966 0 1.75.784 1.75 1.75v1.5A1.75 1.75 0 0 1 11.25 10h-6.5A1.75 1.75 0 0 1 3 8.25Zm1.47-.53a.75.75 0 0 0 0 1.06l1.5 1.5a.75.75 0 0 0 1.06 0L8 7.81l.97.97a.75.75 0 0 0 1.06 0l1.5-1.5a.749.749 0 0 0-.326-1.275.749.749 0 0 0-.734.215l-.97.97-.97-.97a.75.75 0 0 0-1.06 0l-.97.97-.97-.97a.75.75 0 0 0-1.06 0Zm1.03 6.03a.75.75 0 0 1 .75-.75h3.5a.75.75 0 0 1 0 1.5h-3.5a.75.75 0 0 1-.75-.75Z'],
    copy: ['M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z', 'M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z'],
    book: ['M0 1.75A.75.75 0 0 1 .75 1h4.253c1.227 0 2.317.59 3 1.501A3.743 3.743 0 0 1 11.006 1h4.245a.75.75 0 0 1 .75.75v10.5a.75.75 0 0 1-.75.75h-4.507a2.25 2.25 0 0 0-1.591.659l-.622.621a.75.75 0 0 1-1.06 0l-.622-.621A2.25 2.25 0 0 0 5.258 13H.75a.75.75 0 0 1-.75-.75Zm7.251 10.324.004-5.073-.002-2.253A2.25 2.25 0 0 0 5.003 2.5H1.5v9h3.757a3.75 3.75 0 0 1 1.994.574ZM8.755 4.75l-.004 7.322a3.752 3.752 0 0 1 1.992-.572H14.5v-9h-3.495a2.25 2.25 0 0 0-2.25 2.25Z'],
    sparkle: ['M7.53 1.282a.5.5 0 0 1 .94 0l.478 1.306a7.492 7.492 0 0 0 4.464 4.464l1.305.478a.5.5 0 0 1 0 .94l-1.305.478a7.492 7.492 0 0 0-4.464 4.464l-.478 1.305a.5.5 0 0 1-.94 0l-.478-1.305a7.492 7.492 0 0 0-4.464-4.464L1.282 8.47a.5.5 0 0 1 0-.94l1.306-.478a7.492 7.492 0 0 0 4.464-4.464Z'],
    down: ['m4.427 7.427 3.396 3.396a.25.25 0 0 0 .354 0l3.396-3.396A.25.25 0 0 0 11.396 7H4.604a.25.25 0 0 0-.177.427Z'],
    open: ['M12.78 5.22a.749.749 0 0 1 0 1.06l-4.25 4.25a.749.749 0 0 1-1.06 0L3.22 6.28a.749.749 0 1 1 1.06-1.06L8 8.939l3.72-3.719a.749.749 0 0 1 1.06 0Z'],
    closed: ['M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06Z'],
    check: ['M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z'],
    gear: ['M8 0a8.2 8.2 0 0 1 .701.031C9.444.095 9.99.645 10.16 1.29l.288 1.107c.018.066.079.158.212.224.231.114.454.243.668.386.123.082.233.09.299.071l1.103-.303c.644-.176 1.392.021 1.82.63.27.385.506.792.704 1.218.315.675.111 1.422-.364 1.891l-.814.806c-.049.048-.098.147-.088.294.016.257.016.515 0 .772-.01.147.038.246.088.294l.814.806c.475.469.679 1.216.364 1.891a7.977 7.977 0 0 1-.704 1.217c-.428.61-1.176.807-1.82.63l-1.102-.302c-.067-.019-.177-.011-.3.071a5.909 5.909 0 0 1-.668.386c-.133.066-.194.158-.211.224l-.29 1.106c-.168.646-.715 1.196-1.458 1.26a8.006 8.006 0 0 1-1.402 0c-.743-.064-1.289-.614-1.458-1.26l-.289-1.106c-.018-.066-.079-.158-.212-.224a5.738 5.738 0 0 1-.668-.386c-.123-.082-.233-.09-.299-.071l-1.103.303c-.644.176-1.392-.021-1.82-.63a8.12 8.12 0 0 1-.704-1.218c-.315-.675-.111-1.422.363-1.891l.815-.806c.05-.048.098-.147.088-.294a6.214 6.214 0 0 1 0-.772c.01-.147-.038-.246-.088-.294l-.815-.806C.635 6.045.431 5.298.746 4.623a7.92 7.92 0 0 1 .704-1.217c.428-.61 1.176-.807 1.82-.63l1.102.302c.067.019.177.011.3-.071.214-.143.437-.272.668-.386.133-.066.194-.158.211-.224l.29-1.106C6.009.645 6.556.095 7.299.03 7.53.01 7.764 0 8 0Zm-.571 1.525c-.036.003-.108.036-.137.146l-.289 1.105c-.147.561-.549.967-.998 1.189-.173.086-.34.183-.5.29-.417.278-.97.423-1.529.27l-1.103-.303c-.109-.03-.175.016-.195.045-.22.312-.412.644-.573.99-.014.031-.021.11.059.19l.815.806c.411.406.562.957.53 1.456a4.709 4.709 0 0 0 0 .582c.032.499-.119 1.05-.53 1.456l-.815.806c-.081.08-.073.159-.059.19.162.346.353.677.573.989.02.03.085.076.195.046l1.102-.303c.56-.153 1.113-.008 1.53.27.161.107.328.204.501.29.447.222.85.629.997 1.189l.289 1.105c.029.109.101.143.137.146a6.6 6.6 0 0 0 1.142 0c.036-.003.108-.036.137-.146l.289-1.105c.147-.561.549-.967.998-1.189.173-.086.34-.183.5-.29.417-.278.97-.423 1.529-.27l1.103.303c.109.029.175-.016.195-.045.22-.313.411-.644.573-.99.014-.031.021-.11-.059-.19l-.815-.806c-.411-.406-.562-.957-.53-1.456a4.709 4.709 0 0 0 0-.582c-.032-.499.119-1.05.53-1.456l.815-.806c.081-.08.073-.159.059-.19a6.464 6.464 0 0 0-.573-.989c-.02-.03-.085-.076-.195-.046l-1.102.303c-.56.153-1.113.008-1.53-.27a4.44 4.44 0 0 0-.501-.29c-.447-.222-.85-.629-.997-1.189l-.289-1.105c-.029-.11-.101-.143-.137-.146a6.6 6.6 0 0 0-1.142 0ZM11 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9.5 8a1.5 1.5 0 1 0-3.001.001A1.5 1.5 0 0 0 9.5 8Z'],
    'code-review': ['M1.75 1h12.5c.966 0 1.75.784 1.75 1.75v8.5A1.75 1.75 0 0 1 14.25 13H8.061l-2.574 2.573A1.458 1.458 0 0 1 3 14.543V13H1.75A1.75 1.75 0 0 1 0 11.25v-8.5C0 1.784.784 1 1.75 1ZM1.5 2.75v8.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h6.5a.25.25 0 0 0 .25-.25v-8.5a.25.25 0 0 0-.25-.25H1.75a.25.25 0 0 0-.25.25Zm5.28 1.72a.75.75 0 0 1 0 1.06L5.31 7l1.47 1.47a.751.751 0 0 1-.018 1.042.751.751 0 0 1-1.042.018l-2-2a.75.75 0 0 1 0-1.06l2-2a.75.75 0 0 1 1.06 0Zm2.44 0a.75.75 0 0 1 1.06 0l2 2a.75.75 0 0 1 0 1.06l-2 2a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L10.69 7 9.22 5.53a.75.75 0 0 1 0-1.06Z'],
    kebab: ['M8 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM1.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm13 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z'],
    alert: ['M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z'],
    lock: ['M4 4a4 4 0 0 1 8 0v2h.25c.966 0 1.75.784 1.75 1.75v5.5A1.75 1.75 0 0 1 12.25 15h-8.5A1.75 1.75 0 0 1 2 13.25v-5.5C2 6.784 2.784 6 3.75 6H4Zm8.25 3.5h-8.5a.25.25 0 0 0-.25.25v5.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-5.5a.25.25 0 0 0-.25-.25ZM10.5 6V4a2.5 2.5 0 1 0-5 0v2Z'],
    pencil: ['M11.013 1.427a1.75 1.75 0 0 1 2.474 0l1.086 1.086a1.75 1.75 0 0 1 0 2.474l-8.61 8.61c-.21.21-.47.364-.756.445l-3.251.93a.75.75 0 0 1-.927-.928l.929-3.25c.081-.286.235-.547.445-.758l8.61-8.61Zm.176 4.823L9.75 4.81l-6.286 6.287a.253.253 0 0 0-.064.108l-.558 1.953 1.953-.558a.253.253 0 0 0 .108-.064Zm1.238-3.763a.25.25 0 0 0-.354 0L10.811 3.75l1.439 1.44 1.263-1.263a.25.25 0 0 0 0-.354Z'],
    file: ['M2 1.75C2 .784 2.784 0 3.75 0h6.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h9.5a.25.25 0 0 0 .25-.25V6h-2.75A1.75 1.75 0 0 1 9 4.25V1.5Zm6.75.062V4.25c0 .138.112.25.25.25h2.688Z'],
    comment: ['M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z'],
    'arrow-up': ['M3.47 7.78a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0l4.25 4.25a.751.751 0 0 1-.018 1.042.751.751 0 0 1-1.042.018L9 4.81v7.44a.75.75 0 0 1-1.5 0V4.81L4.53 7.78a.75.75 0 0 1-1.06 0Z'],
    'arrow-down': ['M13.03 8.22a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L3.47 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018l2.97 2.97V3.75a.75.75 0 0 1 1.5 0v7.44l2.97-2.97a.75.75 0 0 1 1.06 0Z'],
    'link-external': ['M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z'],
    x: ['M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z']
  };

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: PrrAttrs | null, ...children: PrrChild[]) {
    const made = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([name, value]) => {
      if (value == null || value === false) return;
      made.setAttribute(name, value === true ? '' : value as string);
    });
    made.append(...children.filter((child) => child != null && child !== false && child !== '') as (Node | string)[]);
    return made;
  }

  // a highlighter is not an Octicon, so it is drawn with a stroke: [path, what fills it]
  const DRAWN: Record<string, [string, string][]> = {
    marker: [['M9.67 1.79l3.54 3.54-4.6 4.6-2.12.7-2.12-2.12.7-2.12Z', 'none'], ['M4.37 8.51l2.12 2.12-1.7 1.7-3.04-1.2Z', 'currentColor'], ['M8.5 14.25h5.75', 'none']],
  };

  function icon(name: string) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    Object.entries({ class: 'prr-icon', viewBox: '0 0 16 16', width: '16', height: '16', 'aria-hidden': 'true', focusable: 'false' }).forEach(([n, v]) => svg.setAttribute(n, v));
    (PATHS[name] || []).forEach((d) => { const path = document.createElementNS(ns, 'path'); path.setAttribute('d', d); svg.appendChild(path); });
    (DRAWN[name] || []).forEach(([d, fill]) => {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      // inline, since .prr-icon fills every path
      path.style.cssText = `fill: ${fill}; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round`;
      svg.append(path);
    });
    return svg;
  }

  // every button of ours: the one place the classes are put together, and where a press that should do nothing is stopped
  function button(label: PrrChild, attrs?: PrrAttrs | null, ...variants: string[]) {
    const made = el('button', { type: 'button', ...attrs, class: ['prr-button', ...variants.map((v) => 'prr-button-' + v), attrs?.class].filter(Boolean).join(' ') }, label);
    // added first, so it runs before any handler of the caller
    made.addEventListener('click', (event) => { if (made.getAttribute('aria-disabled') === 'true') { event.preventDefault(); event.stopImmediatePropagation(); } });
    // Enter held down would press again and again
    made.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); });
    return made;
  }

  // Greyed and doing nothing, but still holding the focus, which a disabled button drops.
  function off(target: HTMLButtonElement, is: boolean) {
    if (is) target.setAttribute('aria-disabled', 'true'); else target.removeAttribute('aria-disabled');
  }

  // Runs what a press starts, and takes no second press until it has settled.
  async function once<T>(target: HTMLButtonElement, run: () => T | Promise<T>) {
    if (target.getAttribute('aria-disabled') === 'true') return undefined;
    off(target, true);
    try { return await run(); } finally { off(target, false); }
  }

  // A status region that is empty when it is added, then filled, which is what makes a screen reader say it.
  function announcer() {
    const node = el('span', { class: 'prr-sr', role: 'status' });
    return { node, say: (words: string) => { node.textContent = ''; setTimeout(() => { node.textContent = words; }, 50); } };
  }

  let ids = 0;
  const id = (stem: string) => stem + '-' + (ids += 1);
  const plural = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);

  // Focus we hand back after a box closes. The browser rings any focus a script moves, so after a click it is marked to
  // stay quiet; a key press or leaving the button brings the ring back.
  let byPointer = false;
  // the unit tests load this with no page
  if (typeof addEventListener === 'function') {
    addEventListener('pointerdown', () => { byPointer = true; }, true);
    addEventListener('keydown', () => { byPointer = false; }, true);
  }
  function returnFocus(target: HTMLElement) {
    if (byPointer) {
      target.setAttribute('data-prr-quiet', '');
      const loud = () => { target.removeAttribute('data-prr-quiet'); target.removeEventListener('keydown', loud); target.removeEventListener('blur', loud); };
      target.addEventListener('keydown', loud);
      target.addEventListener('blur', loud);
    }
    target.focus({ preventScroll: true });
  }

  // On the document, because a tooltip can be hovered while the focus is somewhere else
  function hushTip(anchor: HTMLElement, held: () => boolean = () => false) {
    const escape = (event: KeyboardEvent) => {
      if (!anchor.isConnected) document.removeEventListener('keydown', escape, true);
      else if (event.key === 'Escape') anchor.setAttribute('data-prr-hushed', '');
    };
    ['pointerenter', 'focusin'].forEach((type) => anchor.addEventListener(type, () => document.addEventListener('keydown', escape, true)));
    ([['pointerleave', ':focus-within'], ['focusout', ':hover']] as const).forEach(([type, still]) => anchor.addEventListener(type, () => {
      if (!held()) anchor.removeAttribute('data-prr-hushed');
      if (!anchor.matches(still)) document.removeEventListener('keydown', escape, true);
    }));
  }

  // Only the first tooltip waits: one reached while another is up, or just after it, shows at once
  let tipShows = Infinity, tipGone = -Infinity, tipOn: Element | null = null;
  function tipIn(wait: number, on: Element) {
    // a tooltip whose control was redrawn away never says it left
    const now = performance.now(), warm = (now >= tipShows && !!tipOn?.isConnected) || now - tipGone < 300;
    tipOn = on;
    tipShows = warm ? now : now + wait;
    return warm;
  }
  function tipOut() {
    const now = performance.now();
    if (now >= tipShows) tipGone = now;
    tipShows = Infinity;
  }

  // An icon button with its name in the styled tooltip (.prr-tip), which is hushed while the menu it opens is up
  function tip(part: HTMLElement, name: string, below = false) {
    const box = el('span', { class: 'prr-tip-anchor' + (below ? ' prr-tip-below' : '') }, part, el('span', { class: 'prr-tip', 'aria-hidden': 'true' }, name));
    // tooltips are popovers too, so their own toggle must not count as a menu opening
    box.addEventListener('toggle', (event) => {
      if (!(event.target as Element).classList.contains('prr-tip')) box.toggleAttribute('data-prr-hushed', (event as ToggleEvent).newState === 'open');
    }, true);
    hushTip(box, () => !!box.querySelector('[aria-expanded="true"]'));
    return box;
  }

  // Where a convention comes from, as the adapter reported it: "From AGENTS.md", linked when there is an address.
  function from(url?: string | null, source?: string | null) {
    const link = url && /^https:\/\//.test(url) ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, source || 'Read the convention') : null;
    if (!link && !source) return null;
    return el('p', { class: 'prr-from' }, source ? 'From ' : null, link || source);
  }

  const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  function age(created?: string) {
    const seconds = created ? (Date.now() - Date.parse(created)) / 1000 : NaN;
    if (Number.isNaN(seconds)) return '';
    const unit = UNITS.find(([, size]) => seconds >= size);
    return unit ? new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' }).format(-Math.floor(seconds / unit[1]), unit[0]) : 'just now';
  }

  UI.kit = { el, icon, button, off, once, announcer, id, plural, returnFocus, hushTip, tip, tipIn, tipOut, from, age };
})(self);
