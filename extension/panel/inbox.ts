// The side panel's Inbox: the pull requests GitHub says need you, under your unfinished work. Everything is shown as text.
interface PanelInboxCtx {
  read(force: boolean): Promise<PrrInboxResult | null>;
  open(url: string): void;
  watch?(changed: (result: PrrInboxResult | null) => void): void;
  changed?(): void;
}
interface PanelInbox {
  load(force: boolean): Promise<void>;
  reread(keys: string[]): Promise<void>;
  signedOut(): boolean;
  sectionOf(key: string): { name: string; reason?: string } | null;
  sync(keys: string[], tabKey: string): void;
}
interface PrrUi { inbox: { mount(host: HTMLElement, ctx: PanelInboxCtx): PanelInbox } }
(function () {
  'use strict';
  const PRR = self.PRR;
  const INBOX = self.PRR_INBOX;
  const UI = (self.PRRUI = self.PRRUI || {} as PrrUi);
  const SIGN_IN = 'https://github.com/login';

  const address = (row: PrrInboxRow) => 'https://github.com/' + encodeURIComponent(row.owner) + '/' + encodeURIComponent(row.repo) + '/pull/' + Number(row.pr);

  // ctx: read(force) gives the result, open(url), watch(fn) gives a result another panel read or null when the account
  // changed, changed() says the list is new. The result's shape is in lib/inbox.js.
  function mount(host: HTMLElement, ctx: PanelInboxCtx): PanelInbox {
    const el = PRR.el;
    let result: PrrInboxResult | null = null, reading = false, asked = 0, current = '', taken = new Set<string>(), leaving = new Set<string>(), wake: number | ReturnType<typeof setTimeout> = 0;
    const opened = new Set<string>();   // long sections shown in full

    const heading = el('h2', 'prrv-h1', 'Inbox');
    heading.tabIndex = -1;
    const refresh = el('button', 'prrui-btn', 'Refresh');
    refresh.type = 'button';
    const top = el('div', 'prrv-top');
    // a list that looks the same still says it was read again
    const updated = el('p', 'prrv-updated');
    updated.setAttribute('role', 'status');
    top.append(heading, updated, refresh);
    const said = el('p', 'prrv-note');
    said.setAttribute('role', 'status');
    said.setAttribute('aria-live', 'polite');
    const body = el('div', 'prrv-body');
    host.replaceChildren(top, said, body);

    function link(cls: string, url: string, text?: string) {
      const a = el('a', cls, text);
      a.href = url;
      // signing in opens a new tab, so the tab you are on stays as it is
      if (url === SIGN_IN) { a.target = '_blank'; a.rel = 'noopener'; return a; }
      a.addEventListener('click', (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        ctx.open(url);
      });
      return a;
    }

    function item(row: PrrInboxRow) {
      const li = el('li', 'prrv-row');
      const a = link('prrv-link', address(row));
      const key = INBOX.keyOf(row);
      a.dataset.key = key;
      if (key === current) a.setAttribute('aria-current', 'page');
      a.appendChild(el('span', 'prrv-where', PRR.clean(row.owner + '/' + row.repo, 120) + ' #' + Number(row.pr)));
      a.appendChild(el('span', 'prrv-title', PRR.clean(row.title, 200)));
      if (row.reason) a.appendChild(UI.reason(row.reason));
      else if (row.author) a.appendChild(el('span', 'prrv-what', 'by ' + PRR.clean(row.author, 60)));
      li.appendChild(a);
      return li;
    }

    const clock = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

    // GitHub asked for a wait, and something is missing that asking again would bring
    const failedIn = () => INBOX.SECTIONS.filter((s: unknown, i: number) => result && result.sections && result.sections[i].failed).map((s: { name: string }) => s.name);
    const broken = () => !!result && (result.state === 'offline' || result.state === 'changed' || (result.state === 'ok' && failedIn().length > 0));
    const waiting = () => broken() && result!.waitUntil > Date.now();

    function retry(name: string) {
      const b = el('button', 'prrui-btn', 'Try again');
      b.type = 'button';
      b.dataset.key = 'again ' + name;
      if (name !== 'all') b.setAttribute('aria-label', 'Try again to read ' + name);
      b.addEventListener('click', () => { if (!reading) load(true); });
      return b;
    }

    // The one sentence about the list, or nothing when the list speaks for itself
    function words(shown: number) {
      if (!result) return reading ? 'Loading…' : 'Could not read GitHub\'s inbox.';
      if (result.state === 'not-agreed') return '';
      if (result.state === 'signed-out') return 'Sign in to GitHub to see your inbox.';
      const limited = result.waitUntil > Date.now() ? 'GitHub asked us to slow down. Try again after ' + clock(result.waitUntil) + '.' : '';
      const from = result.sections && (result.listAt || result.at) ? ' This list is from ' + clock(result.listAt || result.at) + '.' : '';
      if (result.state === 'changed') return 'Could not read GitHub\'s inbox. Check it on GitHub below.';
      if (result.state === 'offline') return (limited || 'Could not reach GitHub. Check your connection.') + from;
      const failed = failedIn();
      if (failed.length) return failed.map((name: string) => 'Could not read ' + name + '.').concat(limited || []).join(' ');
      if (shown || result.sections!.some((s) => s.total)) return '';
      return result.sections!.some((s) => s.rows.length) ? 'Everything that needs you is listed above.' : 'Nothing needs you right now. Open any pull request on GitHub to start.\nShows the last month, without team requests or drafts.';
    }

    function render() {
      // before consent the line at the top of the panel says it all
      host.hidden = !!result && result.state === 'not-agreed';
      const focused = body.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : null;
      const parts: HTMLElement[] = [];
      let shown = 0;
      ((result && result.sections) || []).forEach((section, i) => {
        const rows = section.rows.filter((row) => !taken.has(INBOX.keyOf(row)) && !leaving.has(INBOX.keyOf(row)));
        // `total` is set only when GitHub counts more than were read
        if (!rows.length && !section.total && !section.failed) return;
        shown += rows.length;
        const title = el('h3', 'prrv-h2', INBOX.SECTIONS[i].name);
        title.appendChild(el('span', 'prrv-count', String(rows.length)));
        const list = el('ul', 'prrv-list');
        const key = INBOX.SECTIONS[i].key;
        const cut = !opened.has(key) && rows.length > 10;
        (cut ? rows.slice(0, 10) : rows).forEach((row) => list.appendChild(item(row)));
        if (section.failed) {
          title.lastChild!.remove();
          const note = el('div', 'prrui-notice prrv-error');
          note.dataset.tone = 'danger';
          note.appendChild(el('span', '', 'Could not read ' + INBOX.SECTIONS[i].name + '.'));
          if (!waiting()) note.appendChild(retry(INBOX.SECTIONS[i].name));
          parts.push(title, note);
          return;
        }
        parts.push(title);
        if (rows.length) parts.push(list);
        if (cut) {
          const more = el('button', 'prrui-btn', 'Show all ' + rows.length);
          more.type = 'button';
          more.dataset.next = INBOX.keyOf(rows[10]);   // so a new eleventh row replaces the button that focuses it
          more.setAttribute('aria-label', 'Show all ' + rows.length + ' in ' + INBOX.SECTIONS[i].name);
          more.addEventListener('click', () => {
            opened.add(key);
            render();
            body.querySelector<HTMLElement>('[data-key="' + CSS.escape(INBOX.keyOf(rows[10])) + '"]')!.focus();
          });
          parts.push(more);
        }
        if (section.total) parts.push(el('p', 'prrv-hint prrv-short', 'GitHub counts ' + Number(section.total) + ' here. Some are not shown.'));
      });
      const text = words(shown);
      // written only when it changes, so a screen reader hears it once
      if (said.textContent !== text) said.textContent = text;
      // failures look like failures; a failed section says so in its own place, so this line is then only read out
      const sections = failedIn().length > 0 && result!.state === 'ok';
      said.className = sections && !waiting() ? 'prrv-said' : broken() ? 'prrv-note prrui-notice' : 'prrv-note';
      if (broken() && !sections) said.dataset.tone = 'danger';
      else delete said.dataset.tone;
      if (broken() && !sections && !waiting()) parts.unshift(retry('all'));
      clearTimeout(wake);
      if (waiting()) {
        refresh.setAttribute('aria-disabled', 'true');
        wake = setTimeout(render, result!.waitUntil - Date.now() + 100);
      } else if (!reading) refresh.removeAttribute('aria-disabled');
      const foot = el('p', 'prrv-foot');
      const signedOut = !!result && result.state === 'signed-out';
      const away = link('', signedOut ? SIGN_IN : INBOX.PAGE, signedOut ? 'Sign in to GitHub' : 'Open GitHub\'s inbox');
      away.dataset.key = 'away';
      foot.appendChild(away);
      parts.push(foot);
      // the same list is left in place: nothing to lay out again, and hover and focus stay
      if (parts.length !== body.children.length || !parts.every((part, i) => part.isEqualNode(body.children[i]))) body.replaceChildren(...parts);
      if (focused) {
        const again = body.querySelector<HTMLElement>('[data-key="' + CSS.escape(focused) + '"]');
        if (again) again.focus({ preventScroll: true });
        else heading.focus({ preventScroll: true });
      }
    }

    function show(next: PrrInboxResult | null) {
      result = next;
      render();
      if (ctx.changed) ctx.changed();
    }

    async function load(force: boolean) {
      const mine = ++asked;
      reading = true;
      refresh.setAttribute('aria-disabled', 'true');
      if (force) refresh.textContent = 'Refreshing…';
      updated.textContent = '';
      if (!result) render();
      let next: PrrInboxResult | null = null;
      try { next = await ctx.read(force); } catch (e) { next = null; }
      if (mine !== asked) return;
      reading = false;
      refresh.textContent = 'Refresh';
      // no answer from the extension itself: keep what is shown
      show(next || (result && Object.assign({}, result, { state: 'offline' })));
      const readAgain = force && next?.state === 'ok';
      if (readAgain && !failedIn().length) updated.textContent = 'Updated at ' + clock(next!.at) + '.';
    }

    refresh.addEventListener('click', () => { if (!reading && !waiting()) load(true); });
    if (ctx.watch) ctx.watch((next) => { if (next) show(next); else { show(null); load(false); } });

    return {
      load,
      // these were just dealt with here, so GitHub is asked again and they are held back until it has answered.
      // A wait GitHub asked for still holds: only Refresh and Try again are the person asking
      async reread(keys: string[]) {
        keys.forEach((key) => leaving.add(key));
        await load(!(result && result.waitUntil > Date.now()));
        keys.forEach((key) => leaving.delete(key));
        render();
      },
      signedOut: () => !!result && result.state === 'signed-out',
      // which section lists a pull request, and why, for its unfinished card
      sectionOf(key: string) {
        const sections = (result && result.sections) || [];
        const i = sections.findIndex((s) => s.rows.some((row) => INBOX.keyOf(row) === key));
        return i < 0 ? null : { name: INBOX.SECTIONS[i].name, reason: sections[i].rows.find((row) => INBOX.keyOf(row) === key)!.reason };
      },
      // the unfinished cards and the pull request in the tab
      sync(keys: string[], tabKey: string) {
        taken = new Set(keys);
        current = tabKey;
        render();
      }
    };
  }

  UI.inbox = { mount };
})();
