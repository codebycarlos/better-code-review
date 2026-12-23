// What a menu action shows under GitHub's pending comment: a panel (the reason, the note, the similar code) and a one-line
// status. Nothing is drawn there until an action asks for it, and it goes again when the panel is closed and the status has faded.
// A failure stays until it is dismissed or the next action succeeds. Each message is also read out by one live region on the page.
// It sits in a closed shadow root, because it holds text of the review that the reviewer has not posted. One host for each
// comment on each surface; when React redraws the comment, the next pass puts the same host back, with what was typed in it.
(function (PRR) {
  'use strict';
  if (PRR.under) return;
  const C = PRR.anchors.comments;
  const HOST = 'prr-under';
  const LIVE = 'prr-live';
  const STATUS_MS = 4000;
  const E = self.PRRUI.errors;
  const U = (PRR.under = {});
  const states = new Map();       // surface:comment id -> {key, host, root, status, panels: Map(name -> section), comment, timer}

  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif';
  const MONO = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace';
  const CSS = `
:host { display: block; }
.box { box-sizing: border-box; margin: 8px 0 0; font: 14px/1.5 ${FONT}; color: var(--fgColor-default, #1f2328); text-align: left; white-space: normal; }
/* On the React page the host is a child of the thread's own box, which has no padding: this lines it up with the comment's text. */
:host([data-prr-flavour="react"]) .box { margin: 8px 12px 0; }
.status { margin: 0 0 8px; font-size: 12px; color: var(--fgColor-muted, #59636e); }
.status:empty { display: none; }
.panel { box-sizing: border-box; margin: 0 0 8px; padding: 8px 12px 12px; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 6px; background: var(--bgColor-default, #fff); }
.panel[hidden] { display: none; }
.panel:focus { outline: none; }
.panel:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 4px; }
.title { margin: 0; font-size: 12px; font-weight: 600; color: var(--fgColor-muted, #59636e); }
.btn {
  appearance: none; display: inline-flex; align-items: center; box-sizing: border-box; height: 28px; padding: 0 8px; margin: 0;
  border: 1px solid var(--button-default-borderColor-rest, var(--borderColor-default, #d1d9e0)); border-radius: 6px; cursor: pointer;
  background: var(--button-default-bgColor-rest, #f6f8fa); color: var(--button-default-fgColor-rest, var(--fgColor-default, #1f2328));
  font: 500 12px/20px ${FONT}; white-space: nowrap;
}
.btn:hover { background: var(--button-default-bgColor-hover, #eff2f5); }
.btn:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
.btn[aria-disabled="true"] { color: var(--control-fgColor-disabled, #818b98); cursor: not-allowed; }
.btn.quiet { border-color: transparent; background: transparent; color: var(--fgColor-muted, #59636e); }
.btn.quiet:hover { background: var(--control-transparent-bgColor-hover, #818b981a); }
.btn.icon { justify-content: center; width: 28px; padding: 0; }
.btn.primary { background: var(--button-primary-bgColor-rest, #1f883d); border-color: var(--button-primary-borderColor-rest, #1f883d); color: var(--button-primary-fgColor-rest, #fff); }
.btn.primary:hover { background: var(--button-primary-bgColor-hover, #1c8139); }
.p { margin: 0 0 8px; overflow-wrap: anywhere; }
.p:last-child { margin-bottom: 0; }
.muted { color: var(--fgColor-muted, #59636e); font-size: 12px; }
.quote { margin: 0 0 8px; padding: 8px 12px; overflow: auto; font: 12px/1.45 ${MONO}; background: var(--bgColor-muted, #f6f8fa); border-radius: 6px; }
.prr-code { padding: .2em .4em; font: 85% ${MONO}; background: var(--bgColor-neutral-muted, #818b981f); border-radius: 6px; }
/* The panel's title already shows these words, so the label is kept for screen readers and for a click on the name only. */
.note-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.note-text {
  display: block; box-sizing: border-box; width: 100%; min-height: 64px; padding: 5px 12px; resize: vertical; font: 14px/20px ${FONT};
  color: var(--fgColor-default, #1f2328); background: var(--bgColor-default, #fff); border: 1px solid var(--control-borderColor-rest, var(--borderColor-default, #d1d9e0)); border-radius: 6px;
}
.note-text:focus { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -1px; }
.note-help { margin: 4px 0 8px; font-size: 12px; color: var(--fgColor-muted, #59636e); }
.bar { display: flex; gap: 8px; }
`;
  U.el = (tag, className, text) => PRR.el(tag, className, text);

  function styles(root) {
    const extra = ['reason', 'errors'].map((name) => (self.PRRUI[name] || {}).css || '').join('');
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS + extra);
      root.adoptedStyleSheets = [sheet];           // a constructed sheet ignores the page's content security policy
      return;
    } catch (e) { /* the style element below */ }
    const style = document.createElement('style');
    style.textContent = CSS + extra;
    root.appendChild(style);
  }

  U.key = (comment) => C.surface(comment) + ':' + (comment.id || comment.nodeId);

  function make(comment) {
    const key = U.key(comment);
    const host = PRR.el('div', HOST);
    host.dataset.prrComment = comment.id || comment.nodeId;
    host.dataset.prrSurface = C.surface(comment);
    host.dataset.prrFlavour = comment.flavour;
    host.dataset.prrVersion = PRR.version;
    const root = host.attachShadow({ mode: PRR.config.shadowMode });
    styles(root);
    const box = PRR.el('div', 'box');
    const status = PRR.el('p', 'status');
    const state = { key, host, root, box, status, error: null, panels: new Map(), comment, timer: 0 };
    state.error = E.build({ dismiss: () => dismiss(state) });
    box.append(state.error.root, status);
    root.appendChild(box);
    // What is typed in a panel stays in it: GitHub's single-key shortcuts listen on the page, and a key typed here is retargeted
    // to the host, which is not a text box as far as the page can tell.
    ['keydown', 'keyup', 'keypress'].forEach((type) => host.addEventListener(type, (e) => {
      if (type === 'keydown' && e.key === 'Escape' && e.isTrusted) escape(state);
      e.stopPropagation();
    }));
    states.set(key, state);
    return state;
  }
  const stateOf = (comment, create) => states.get(U.key(comment)) || (create ? make(comment) : null);
  const openPanels = (state) => Array.from(state.panels.values()).filter((p) => !p.hidden);
  const busy = (state) => !!state.status.textContent || !!state.error.text() || openPanels(state).length > 0;

  function attach(state) {
    const after = C.after(state.comment);
    if (!after || !after.isConnected) return;
    if (state.host.previousElementSibling !== after) after.insertAdjacentElement('afterend', state.host);
  }
  // Shown while it has something to show, and taken off the page otherwise.
  function settle(state) {
    if (busy(state)) attach(state); else state.host.remove();
    state.host.dataset.prrOpen = openPanels(state).map((p) => p.dataset.panel).join(' ');
  }
  function focusKebab(state) {
    const kebab = C.kebab(state.comment);
    if (kebab && kebab.button) kebab.button.focus();
  }
  function closeOpen(state, refocus) {
    const open = openPanels(state);
    open.forEach((p) => { p.hidden = true; });
    settle(state);
    if (open.length && refocus) focusKebab(state);
    if (open.length && PRR.menu) PRR.menu.refresh();
  }

  function dismiss(state) {
    state.error.clear();
    U.announce('');
    settle(state);
    focusKebab(state);
  }
  function escape(state) {
    const hasPanel = openPanels(state).length > 0;
    if (hasPanel) closeOpen(state, true); else if (state.error.text()) dismiss(state);
  }

  let live = null;
  function liveRegion() {
    const stale = !live || !live.host.isConnected;
    if (stale) {
      const host = PRR.el('div', LIVE);
      host.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
      const region = PRR.el('div', 'live');
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      region.setAttribute('aria-atomic', 'true');
      host.attachShadow({ mode: PRR.config.shadowMode }).appendChild(region);
      document.body.appendChild(host);
      live = { host, region };
    }
    return live.region;
  }
  U.announce = function (text) {
    const region = liveRegion();
    region.textContent = '';
    if (text) region.appendChild(PRR.el('span', '', text));
  };
  PRR.hooks.found.push(() => { liveRegion(); });

  U.say = function (comment, text, warn) {
    const state = stateOf(comment, true);
    state.comment = comment;
    clearTimeout(state.timer);
    const failed = !!text && !!warn;
    if (failed) state.error.show(text); else state.error.clear();
    state.status.textContent = failed ? '' : text;
    state.status.dataset.state = state.status.textContent ? 'ok' : '';
    state.host.dataset.prrSaid = failed ? 'error' : (text ? 'ok' : '');
    U.announce(text);
    const fades = !failed && !!text;
    if (fades) state.timer = setTimeout(() => { state.status.textContent = ''; state.status.dataset.state = ''; state.host.dataset.prrSaid = ''; U.announce(''); settle(state); }, STATUS_MS);
    settle(state);
  };

  U.isOpen = function (comment, name) {
    const state = stateOf(comment, false);
    const panel = state ? state.panels.get(name) : null;
    return !!panel && !panel.hidden;
  };

  // Opens the named panel of a comment and closes its other panels. def: {title, label, build(panel, {close}) -> Node}. The panel is built once
  // and kept, so a note that was typed and not saved is still there when it is opened again. Returns the panel.
  U.open = function (comment, name, def) {
    const state = stateOf(comment, true);
    state.comment = comment;
    let panel = state.panels.get(name);
    if (!panel) {
      panel = PRR.el('section', 'panel');
      panel.dataset.panel = name;
      panel.tabIndex = -1;
      panel.setAttribute('role', 'region');
      panel.setAttribute('aria-label', def.label || def.title);
      if (def.title) {
        const head = PRR.el('div', 'head');
        head.appendChild(PRR.el('h4', 'title', def.title));
        const close = PRR.el('button', 'btn quiet close', 'Close');
        close.type = 'button';
        close.setAttribute('aria-label', 'Close ' + def.title);
        close.addEventListener('click', (e) => { if (e.isTrusted) closeOpen(state, true); });
        head.appendChild(close);
        panel.appendChild(head);
      }
      panel.appendChild(def.build(panel, { close: () => closeOpen(state, true) }));
      state.panels.set(name, panel);
      state.box.appendChild(panel);
    }
    state.panels.forEach((p) => { p.hidden = p !== panel; });
    settle(state);
    return panel;
  };
  U.close = function (comment, name, refocus) {
    const state = stateOf(comment, false);
    const panel = state ? state.panels.get(name) : null;
    if (!panel || panel.hidden) return;
    closeOpen(state, refocus);
  };
  // Closes the named panel on every comment and forgets it, so it is built again the next time (Seen before, once it is turned off).
  U.forget = function (name) {
    states.forEach((state) => {
      const panel = state.panels.get(name);
      if (!panel) return;
      panel.remove();
      state.panels.delete(name);
      settle(state);
    });
  };

  // Called by each pass for a matched comment: puts back what React took away. Returns the key, for sweep.
  U.place = function (comment) {
    const state = stateOf(comment, false);
    if (state) { state.comment = comment; settle(state); }
    return U.key(comment);
  };
  // After a pass: a host whose comment is no longer matched leaves the page. What was typed in it is kept until the page is reset.
  U.sweep = function (keys) {
    states.forEach((state, key) => { if (!keys.has(key) && state.host.isConnected) state.host.remove(); });
  };
  U.drop = function (comment) {
    comment.container.querySelectorAll('.' + HOST).forEach((n) => n.remove());
  };
  U.removeAll = function () {
    states.forEach((state) => { clearTimeout(state.timer); state.host.remove(); });
    states.clear();
    document.querySelectorAll('.' + HOST + ', .' + LIVE).forEach((n) => n.remove());
    live = null;
  };
  // For the specs and the diagnostics: how many hosts are on the page.
  U.count = () => document.querySelectorAll('.' + HOST).length;
})(self.PRR);
