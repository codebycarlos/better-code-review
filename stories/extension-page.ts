// One of the extension's own pages, loaded from its own files in a frame, with a made-up chrome in front of it.
type Stored = Record<string, unknown>;
export interface Ai { said?: { state: string; [more: string]: unknown }; name?: string; press?: boolean; refused?: boolean; hold?: boolean }
interface PageOptions { width: string; height: number; theme: string; helper?: string; stored?: Stored; host?: Record<string, unknown>; ai?: Ai | null; release?: Release }
// whether GitHub has a download of the helper for this version; 'unknown' is offline
type Release = 'yes' | 'no' | 'unknown';
type Done = ((value?: unknown) => void) | undefined;
type Message = { op?: string; type?: string };

function chromeStub(helper: string, version: number, stored: Stored, host: Record<string, unknown>, ai: Ai | null, release: Release) {
  // a story never asks GitHub
  const load = window.fetch.bind(window);
  window.fetch = async (...asked) => {
    if (!String(asked[0]).startsWith('https://github.com/')) return load(...asked);
    if (release === 'unknown') throw new TypeError('Failed to fetch');
    return new Response(null, { status: release === 'yes' ? 200 : 404 });
  };
  // 'arrives' is not installed until the story says that it is
  const absent = () => helper === 'missing' || helper === 'windows' || (helper === 'arrives' && !document.documentElement.dataset.helperThere);
  stored = Object.assign({ 'prr.consent': { version: 1 }, 'prr.consent.ai': { version: 1 } }, stored);
  const answer = (message: Message) => {
    if (absent() || helper === 'other-copy') return undefined;
    const v = helper === 'old' ? version - 1 : version;
    if (message.op === 'hello') return { v, ok: true, host_version: helper === 'behind' ? '1.9' : '2.0', commands: helper === 'no-reviewer' ? 'missing' : 'ok', tools: { gh: helper !== 'no-gh' }, ais: helper === 'no-ai' ? [] : ['claude'] };
    if (message.op === 'settings_read') return { v, ok: true, path: '/home/you/.config/ai-pr-review/settings.json', shown: '~/.config/ai-pr-review/settings.json', exists: true, rev: '1', data: {}, problem: '', ...host };
    if (message.op === 'settings_write') return { v, ok: true, written: true };
    if (message.op === 'github_signed_in') return { v, ok: true, signed_in: helper !== 'signed-out' };
    return { v, ok: true, repos: [], running: 0, answer_command: 'ok', ...host };
  };
  // storage answers a callback or a promise, as Chrome's does
  const give = (value: unknown, done: Done) => { if (done) done(value); return Promise.resolve(value); };
  const read = (keys?: string | string[] | null): Stored => {
    if (keys == null) return { ...stored };
    return Object.fromEntries(([] as string[]).concat(keys).filter((key) => key in stored).map((key) => [key, stored[key]]));
  };
  // the "Your AI" row: `said` answers hello and connect, `name` is typed in, `press` presses Connect
  const said = (ai && ai.said) || { state: 'none' };
  if (ai) {
    const act = setInterval(() => {
      if (document.documentElement.dataset.ready !== 'true') return;
      clearInterval(act);
      if (ai.name === 'Codex') document.getElementById('ai-kind-codex')!.click();
      else if (ai.name && ai.name !== 'Claude') { document.getElementById('ai-kind-other')!.click(); (document.getElementById('ai-name') as HTMLInputElement).value = ai.name; }
      if (ai.press) document.getElementById('ai-connect')!.click();
    }, 50);
  }
  const runtime: { lastError?: { message: string } } = {};
  (window as { chrome: unknown }).chrome = {
    permissions: { request: () => Promise.resolve(!(ai && ai.refused)) },
    runtime: Object.assign(runtime, {
      id: 'abcdefghijklmnopabcdefghijklmnop',
      sendMessage: (message: Message, done?: (value: unknown) => void) => {
        // the side panel asks for the inbox and waits on the promise
        if (!done) return Promise.resolve({ v: version, ok: true, inbox: { state: 'ok', sections: [{ rows: [] }, { rows: [] }, { rows: [] }] } });
        if (ai && ai.hold && message.type === 'ai.connect') return;
        setTimeout(() => done({ v: version, ok: true, ai: said }));
      },
      connect: () => ({ onDisconnect: { addListener: () => {} } }),
      getURL: (file: string) => '/ext/' + file,
      getManifest: () => ({ version: '2.0' }),
      getPlatformInfo: () => Promise.resolve({ os: helper === 'windows' ? 'win' : 'mac' }),
      // 'silent' never answers, which shows what is drawn while the helper is being asked
      sendNativeMessage: (name: string, message: Message, done: (value: unknown) => void) => helper !== 'silent' && setTimeout(() => {
        runtime.lastError = absent() ? { message: 'Specified native messaging host not found.' }
          : helper === 'other-copy' ? { message: 'Access to the specified native messaging host is forbidden.' } : undefined;
        done(answer(message));
        runtime.lastError = undefined;
      }),
      openOptionsPage: () => {}
    }),
    storage: {
      local: {
        get: (keys: string | string[] | null, done: Done) => give(read(keys), done),
        set: (changes: Stored, done: Done) => { Object.assign(stored, changes); return give(undefined, done); },
        remove: (keys: string | string[], done: Done) => { ([] as string[]).concat(keys).forEach((key) => delete stored[key]); return give(undefined, done); }
      },
      onChanged: { addListener: () => {} }
    },
    commands: { getAll: (done: (all: { name: string; shortcut: string }[]) => void) => done([{ name: 'open-side-panel', shortcut: 'Alt+Shift+R' }]) },
    windows: { getCurrent: () => Promise.resolve({ id: 1 }) },
    tabs: { query: () => Promise.resolve([{ id: 1 }]), getCurrent: () => Promise.resolve({ id: 1 }) }
  };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
  // an export says it worked without saving a file on this computer
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (!this.download) click.call(this); };
}

export function extensionPage(path: string, { width, height, theme, helper = 'ok', stored = {}, host = {}, ai = null, release = 'yes' }: PageOptions) {
  const frame = document.createElement('iframe');
  frame.title = path;
  frame.style.cssText = 'display:block;border:0;width:' + width + ';height:' + height + 'px;color-scheme:' + theme;
  const folder = '/ext/' + path.slice(0, path.lastIndexOf('/') + 1);
  fetch('/ext/' + path).then((reply) => reply.text()).then((html) => {
    const args = [helper, self.PRR_CONTRACT!.version, stored, host, ai, release].map((value) => JSON.stringify(value)).join(',');
    const stub = '<base href="' + folder + '"><script>(' + chromeStub + ')(' + args + ')</' + 'script>';
    // the page's own files are named in full: Chrome looks ahead for them before it reads <base>
    const placed = html.replace(/ (src|href)="(?![a-z]+:|\/|#)/g, ' $1="' + folder);
    frame.srcdoc = placed.replace('<head>', '<head>' + stub);
  });
  return frame;
}

// A play function: waits until the page in the frame has started, then acts on it.
export const inPage = (act: (page: Document, view: Window) => unknown) => async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const frame = canvasElement.querySelector('iframe')!;
  while (!(frame.contentDocument && frame.contentDocument.documentElement.dataset.ready)) await new Promise((next) => setTimeout(next, 50));
  await act(frame.contentDocument, frame.contentWindow!);
};
