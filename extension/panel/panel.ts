// The side panel: the pull requests with something unfinished, read from this browser's storage, then GitHub's inbox.
(function () {
  'use strict';
  const UI = self.PRRUI;
  const pinned = parseInt(new URLSearchParams(location.search).get('tab') || '', 10) || 0;

  // Tells the service worker this panel is open, so the shortcut can close it. A restarted worker is told again.
  async function announce() {
    try {
      const name = 'prr-panel:' + (pinned ? 'tab:' + pinned : 'window:' + (await chrome.windows.getCurrent()).id);
      const port = chrome.runtime.connect({ name });
      port.onDisconnect.addListener(() => { void chrome.runtime.lastError; setTimeout(announce, 250); });
    } catch (e) { /* the extension was reloaded */ }
  }
  announce();

  // The tab this panel belongs to: the one the service worker named when it opened the panel, else the window's active tab
  async function currentTab() {
    try {
      if (pinned) return await chrome.tabs.get(pinned);
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return tabs[0] || null;
    } catch (e) { return null; }
  }

  const pullOf = (url: string | undefined) => {
    const p = /^https:\/\/github\.com\/([^/?#]+\/[^/?#]+\/pull\/\d+)(?:[/?#]|$)/i.exec(url || '');
    return p ? p[1].toLowerCase() : '';
  };

  // Opens a pull request in the panel's tab, so the panel stays beside it. One already open there is left where it is, unless its Files changed is
  // asked for and another tab of it is shown.
  async function open(url: string) {
    const tab = await currentTab();
    const id = tab ? tab.id : null;
    try {
      if (id != null) await chrome.tabs.update(id, pullOf(url) && pullOf(url) === pullOf(tab!.url) && !(/\/files$/.test(url) && !/\/pull\/\d+\/(files|changes)/.test(tab!.url!)) ? { active: true } : { url, active: true });
      else await chrome.tabs.create({ url });
    } catch (e) { window.open(url, '_blank', 'noopener'); }
  }

  const currentUrl = async () => { const tab = await currentTab(); return (tab && tab.url) || ''; };
  // The card of the pull request in the tab says so, so the panel hears when the tab moves
  const onTab = (changed: () => void) => {
    if (!chrome.tabs || !chrome.tabs.onUpdated) return;
    chrome.tabs.onUpdated.addListener((_id: number, info: { url?: string }) => { if (info.url) changed(); });
    chrome.tabs.onActivated.addListener(changed);
  };
  const SEEN = self.PRR_SEEN;
  const INBOX = self.PRR_INBOX;
  const C = self.PRR_CONTRACT;
  let reviews: { redraw(): void } | null = null;
  // The service worker asks GitHub and keeps the answer, so several panels share it
  const inbox = UI.inbox.mount(document.getElementById('inbox')!, {
    open,
    read: async (force: boolean) => {
      const reply = await chrome.runtime.sendMessage({ v: C.version, type: C.message.INBOX, force });
      return reply && reply.ok ? reply.inbox : null;
    },
    watch: (changed: (result: PrrInboxResult | null) => void) => chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'session' && changes[INBOX.KEY] && changes[INBOX.KEY].newValue) changed(changes[INBOX.KEY].newValue as PrrInboxResult);
      if (area === 'local' && (changes[INBOX.LOGIN] || changes['prr.consent'])) changed(null);
    }),
    changed: () => { if (reviews) reviews.redraw(); }
  });
  reviews = UI.reviews.mount(document.getElementById('reviews')!, {
    open, currentUrl, onTab, inbox,
    emptied: () => document.querySelector<HTMLElement>('#inbox h2')!.focus(),
    load: async () => SEEN.list(await chrome.storage.local.get(null)),
    remove: (card: PrrSeenCard) => SEEN.remove(card),
    restore: (card: PrrSeenCard) => SEEN.restore(card),
    // only what SEEN.list reads: other writes (the AI's hello, settings, folds) leave the cards alone
    watch: (changed: () => void) => chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && Object.keys(changes).some((k) => k === SEEN.LOGIN || k.startsWith(SEEN.PREFIX) || k.startsWith(self.PRR_KEEP.PREFIX))) changed();
    })
  });
  // a card that says an AI review is running is brought up to date while the panel is on screen
  const follow = async () => {
    if (document.visibilityState !== 'visible') return;
    if (SEEN.list(await chrome.storage.local.get(null)).some((c) => c.ai && c.ai.state === 'running')) await chrome.runtime.sendMessage({ v: C.version, type: C.message.AI_RUNNING });
  };
  document.addEventListener('visibilitychange', follow);
  setInterval(follow, 5000);
  follow();
  // GitHub is asked only while the panel is on screen: when it opens and when you come back to it
  const look = () => { if (document.visibilityState === 'visible') inbox.load(false); };
  document.addEventListener('visibilitychange', look);
  // The tour takes the panel's place. It is due after the first agreement and when asked for in Preferences.
  const TOUR = 'prr.tour';
  const box = document.getElementById('tour')!;
  const main = box.parentElement!;
  let tour: PrrTourMounted | null = null;
  function endTour() {
    if (!tour) return;
    tour.destroy();
    tour = null;
    box.hidden = true;
    main.classList.remove('tour-on');
    help.button.focus();
    look();
  }
  function startTour(step = 0) {
    if (chrome.storage.local.remove) chrome.storage.local.remove(TOUR);
    if (tour) return tour.go(step);
    main.classList.add('tour-on');
    box.hidden = false;
    tour = UI.tour.mount(box, { end: endTour, start: step });
  }
  const help = UI.menu.build({
    label: '?', name: 'Help and tour', menuName: 'Help and tour',
    groups: [{ items: [{ label: 'Replay tour', onSelect: () => startTour() }] }, { title: 'Go to a step', items: UI.tour.STEPS.map((step, i) => ({ label: step.title, onSelect: () => startTour(i) })) }]
  });
  const helpHost = document.createElement('span');
  helpHost.className = 'tour-help tour-github';
  helpHost.attachShadow({ mode: 'open' }).append(UI.kit.el('style', {}, UI.styles), help.root);
  document.querySelector('.prr-head #preferences')!.before(helpHost);
  const due = () => Promise.resolve(chrome.storage.local.get(TOUR)).then((stored) => { if (stored && stored[TOUR] === 'due') startTour(); });
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[TOUR] && changes[TOUR].newValue === 'due') startTour(); });
  due();
  // signing in happens in another tab while the panel stays on screen
  if (chrome.tabs && chrome.tabs.onActivated) chrome.tabs.onActivated.addListener(() => { if (inbox.signedOut()) look(); });
  look();
})();
