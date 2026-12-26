// One of the extension's own pages, loaded from its own files in a frame, with a made-up chrome in front of it.
function chromeStub(helper, version, stored, host, ai, panelFails) {
  stored = Object.assign({ 'prr.consent': { version: 1 }, 'prr.consent.ai': { version: 1 } }, stored);
  const answer = (message) => {
    if (helper === 'missing') return undefined;
    const v = helper === 'old' ? version - 1 : version;
    if (message.op === 'hello') return { v, ok: true, host_version: '2.0', commands: helper === 'no-reviewer' ? 'missing' : 'ok', tools: {} };
    if (message.op === 'github_signed_in') return { v, ok: true, signed_in: helper !== 'signed-out' };
    return { v, ok: true, repos: [], running: 0, answer_command: 'ok', ...host };
  };
  // storage answers a callback or a promise, as Chrome's does
  const give = (value, done) => { if (done) done(value); return Promise.resolve(value); };
  const read = (keys) => {
    if (keys == null) return { ...stored };
    return Object.fromEntries([].concat(keys).filter((key) => key in stored).map((key) => [key, stored[key]]));
  };
  // the "Your AI" row: `said` answers hello and connect, `name` is typed in, `press` presses Connect
  const said = (ai && ai.said) || { state: 'none' };
  if (ai) {
    const act = setInterval(() => {
      if (document.documentElement.dataset.ready !== 'true') return;
      clearInterval(act);
      document.getElementById('ai-group').open = true;
      document.querySelector('[aria-controls="panel-ai"]').click();
      if (ai.name && ai.name !== 'Claude') { document.getElementById('ai-kind-other').click(); document.getElementById('ai-name').value = ai.name; }
      if (ai.press) document.getElementById('ai-connect').click();
    }, 50);
  }
  window.chrome = {
    permissions: { request: () => Promise.resolve(!(ai && ai.refused)) },
    runtime: {
      id: 'abcdefghijklmnopabcdefghijklmnop',
      sendMessage: (message, done) => {
        if (ai && ai.hold && message.type === 'ai.connect') return;
        setTimeout(() => done({ v: version, ok: true, ai: said }));
      },
      getManifest: () => ({ version: '0' }),
      sendNativeMessage: (name, message, done) => setTimeout(() => {
        window.chrome.runtime.lastError = helper === 'missing' ? { message: 'Specified native messaging host not found.' } : undefined;
        done(answer(message));
        window.chrome.runtime.lastError = undefined;
      }),
      openOptionsPage: () => {}
    },
    storage: {
      local: {
        get: (keys, done) => give(read(keys), done),
        set: (changes, done) => { Object.assign(stored, changes); return give(undefined, done); },
        remove: (keys, done) => { [].concat(keys).forEach((key) => delete stored[key]); return give(undefined, done); }
      },
      onChanged: { addListener: () => {} }
    },
    sidePanel: { open: () => (panelFails ? Promise.reject(new Error('no')) : Promise.resolve()) },
    tabs: { query: (which, done) => { if (done) done([{ id: 1 }]); } }
  };
  // an export says it worked without saving a file on this computer
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (!this.download) click.call(this); };
}

export function extensionPage(path, { width, height, theme, helper = 'ok', stored = {}, host = {}, ai = null, panelFails = false }) {
  const frame = document.createElement('iframe');
  frame.title = path;
  frame.style.cssText = 'display:block;border:0;width:' + width + ';height:' + height + 'px;color-scheme:' + theme;
  const folder = '/ext/' + path.slice(0, path.lastIndexOf('/') + 1);
  fetch('/ext/' + path).then((reply) => reply.text()).then((html) => {
    const args = [helper, self.PRR_CONTRACT.version, stored, host, ai, panelFails].map((value) => JSON.stringify(value)).join(',');
    const stub = '<base href="' + folder + '"><script>(' + chromeStub + ')(' + args + ')</' + 'script>';
    // the page's own files are named in full: Chrome looks ahead for them before it reads <base>
    const placed = html.replace(/ (src|href)="(?![a-z]+:|\/|#)/g, ' $1="' + folder);
    frame.srcdoc = placed.replace('<head>', '<head>' + stub);
  });
  return frame;
}

// A play function: waits until the page in the frame has started, then acts on it.
export const inPage = (act) => async ({ canvasElement }) => {
  const frame = canvasElement.querySelector('iframe');
  while (!(frame.contentDocument && frame.contentDocument.documentElement.dataset.ready)) await new Promise((next) => setTimeout(next, 50));
  await act(frame.contentDocument, frame.contentWindow);
};
