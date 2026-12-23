// One of the extension's own pages, loaded from its own files in a frame, with a made-up chrome in front of it.
function chromeStub(helper, version, stored) {
  const answer = (message) => {
    if (helper === 'missing') return undefined;
    const v = helper === 'old' ? version - 1 : version;
    if (message.op === 'hello') return { v, ok: true, host_version: '2.0', commands: helper === 'no-reviewer' ? 'missing' : 'ok', tools: {} };
    if (message.op === 'github_signed_in') return { v, ok: true, signed_in: helper !== 'signed-out' };
    return { v, ok: true, repos: [], running: 0, answer_command: 'ok' };
  };
  window.chrome = {
    runtime: {
      getManifest: () => ({ version: '0' }),
      sendNativeMessage: (host, message, done) => setTimeout(() => {
        window.chrome.runtime.lastError = helper === 'missing' ? { message: 'Specified native messaging host not found.' } : undefined;
        done(answer(message));
        window.chrome.runtime.lastError = undefined;
      }),
      openOptionsPage: () => {}
    },
    storage: {
      local: {
        get: (key, done) => done({ ...stored }),
        set: (changes, done) => { Object.assign(stored, changes); if (done) done(); return Promise.resolve(); }
      },
      onChanged: { addListener: () => {} }
    },
    tabs: { query: () => {} }
  };
}

export function extensionPage(path, { width, height, theme, helper = 'ok', stored = {} }) {
  const frame = document.createElement('iframe');
  frame.title = path;
  frame.style.cssText = 'display:block;border:0;width:' + width + ';height:' + height + 'px;color-scheme:' + theme;
  const folder = '/ext/' + path.slice(0, path.lastIndexOf('/') + 1);
  fetch('/ext/' + path).then((reply) => reply.text()).then((html) => {
    const args = [helper, self.PRR_CONTRACT.version, stored].map((value) => JSON.stringify(value)).join(',');
    const stub = '<base href="' + folder + '"><script>(' + chromeStub + ')(' + args + ')</' + 'script>';
    frame.srcdoc = html.replace('<head>', '<head>' + stub);
  });
  return frame;
}
