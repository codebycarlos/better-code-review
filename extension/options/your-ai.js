// The "Your AI" row in Preferences. Chrome is asked for native messaging from the Connect click, and nowhere else.
// What a provider says reaches the page only through textContent.
'use strict';
(function () {
  const C = self.PRR_CONTRACT;
  const $ = (id) => document.getElementById(id);
  const DOES = { review: 'run AI reviews', review_since: 'review new commits only', reviews: 'show AI reviews', stop: 'stop a review',
    improve: 'improve a comment', ask: 'answer a question', reply: 'draft a reply', check: 'check what was addressed', walkthrough: 'explain a pull request' };

  const send = (type, more) => new Promise((resolve) => {
    chrome.runtime.sendMessage(Object.assign({ v: C.version, type }, more), (reply) => resolve(chrome.runtime.lastError ? null : reply));
  });
  // a known connection is shown as the field's list writes it
  const shownName = (id) => { const known = Array.from($('ai-names').options).find((one) => one.value.toLowerCase() === id); return known ? known.value : id; };

  function words(ai) {
    if (ai.state === 'ready') {
      const jobs = ai.jobs.map((job) => DOES[job]);
      return 'Connected to ' + ai.name + ', version ' + ai.version + '. ' + (jobs.length ? 'It can: ' + jobs.join(', ') + '.' : 'It offers no jobs.') + (ai.problem ? ' ' + ai.problem : '');
    }
    if (ai.state === 'none') return '';
    if (ai.state === 'missing') return 'Not found. Nothing on this computer is registered for ' + shownName(ai.id) + '. Check the name, or set that connection up.';
    if (ai.state === 'version') return 'Wrong version. ' + ai.detail;
    return ai.detail;
  }

  function show(reply) {
    const ai = reply && reply.ai;
    if (!ai) { $('ai-status').textContent = (reply && reply.detail) || 'The extension did not answer. Try again.'; return; }
    $('value-ai').textContent = ai.state === 'ready' ? 'Connected to ' + ai.name
      : { none: 'Not connected', missing: 'Not found', version: 'Wrong version', permission: 'Not allowed' }[ai.state] || 'Not answering';
    $('ai-status').textContent = words(ai);
    $('ai-disconnect').hidden = ai.state === 'none';
    if (ai.id && !$('ai-name').value) $('ai-name').value = shownName(ai.id);
  }

  const SHARED = ['When you press an AI button, the extension sends that comment, its replies, usernames and related code to the program you choose. That program may send them to an AI company, whose terms then apply.',
    'Other people wrote some of this text. Check that you are allowed to share it. You can disconnect at any time.'];
  // read before the click: reading storage during it could lose the click Chrome needs
  let agreed = false;
  self.PRR_SWITCH.aiAgreed().then((said) => { agreed = said; });

  async function connect(event) {
    event.preventDefault();
    const name = $('ai-name').value.trim();
    if (!/^[A-Za-z0-9_]{1,40}$/.test(name)) { $('ai-status').textContent = 'A connection name has only letters, digits and _.'; $('ai-name').focus(); return; }
    // Chrome asks only while a person's own click still counts, so the request starts inside that click
    const request = () => chrome.permissions.request({ permissions: ['nativeMessaging'] });
    let granted = false;
    try {
      if (agreed) granted = await request();
      else {
        let asked = null;
        const yes = await self.PRRUI.confirm.ask({ title: 'Connect your AI?', lines: SHARED, confirmLabel: 'Agree and connect', opener: $('ai-connect'),
          run: () => { asked = request(); return Promise.all([asked, self.PRR_SWITCH.agreeAi()]); } });
        if (!yes) return;
        agreed = true;
        granted = await asked;
      }
    } catch (e) { /* refused */ }
    if (!granted) { $('ai-status').textContent = 'Chrome did not allow it, so nothing was connected.'; return; }
    $('ai-status').textContent = 'Connecting.';
    show(await send('ai.connect', { id: name }));
  }

  $('ai-extension').textContent = chrome.runtime.id;
  $('ai-form').addEventListener('submit', connect);
  $('ai-disconnect').addEventListener('click', async () => {
    $('ai-name').value = '';
    show(await send('ai.disconnect'));
    $('ai-name').focus();
  });
  send('ai.hello', { fresh: true }).then((reply) => { if (reply && reply.ai) show(reply); });
})();
