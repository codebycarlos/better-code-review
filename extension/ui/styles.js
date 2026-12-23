// The styles of the comment and pull request controls, and the closed shadow root they are drawn in on the page.
// GitHub's own variables colour them, in light and dark. The root is closed because notes, convention text and counts come
// from this computer, and a script of the page must not read them. Every aria id stays inside one root.
// Contract: PRRUI.styles is the CSS; PRRUI.shadow(tag, className, ...children) -> { host, root }.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.shadow) return;
  UI.styles = `:host, .prr-part { font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; color: var(--fgColor-default, #1f2328); }
[hidden] { display: none !important; }
p { margin: 0; }
.prr-icon { display: inline-block; flex: none; fill: currentColor; }
.prr-muted { color: var(--fgColor-muted, #59636e); }
.prr-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.prr-button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; box-sizing: border-box; height: 32px; margin: 0; padding: 0 12px; border: 1px solid var(--button-default-borderColor-rest, #d1d9e0); border-radius: 6px; background: var(--button-default-bgColor-rest, #f6f8fa); color: var(--button-default-fgColor-rest, #25292e); font: inherit; font-weight: 500; white-space: nowrap; cursor: pointer; }
.prr-button:where(:not(:disabled, [aria-disabled="true"])):hover { background: var(--button-default-bgColor-hover, #eff2f5); }
.prr-button:where(:not(:disabled, [aria-disabled="true"])):active { background: var(--button-default-bgColor-active, #e6eaef); }
.prr-button-small { height: 28px; font-size: 12px; }
.prr-button-icon { width: 32px; padding: 0; color: var(--fgColor-muted, #59636e); }
.prr-button-quiet, .prr-button-icon[aria-haspopup] { border-color: transparent; background: transparent; }
.prr-button-primary { border-color: #1f232826; background: var(--button-primary-bgColor-rest, #1f883d); color: var(--button-primary-fgColor-rest, #fff); }
.prr-button-primary:where(:not(:disabled, [aria-disabled="true"])):hover { background: var(--button-primary-bgColor-hover, #1c8139); }
.prr-button-primary:where(:not(:disabled, [aria-disabled="true"])):active { background: var(--button-primary-bgColor-active, #197935); }
.prr-button-quiet:where(:not(:disabled, [aria-disabled="true"])):hover, .prr-button-icon[aria-haspopup]:where(:not(:disabled, [aria-disabled="true"])):hover { background: var(--control-transparent-bgColor-hover, #818b981a); }
.prr-button-quiet:where(:not(:disabled, [aria-disabled="true"])):active, .prr-button-icon[aria-haspopup]:where(:not(:disabled, [aria-disabled="true"])):active { background: var(--control-transparent-bgColor-active, #818b9833); }
.prr-menu-item:where(:not(:disabled, [aria-disabled="true"])):active { background: var(--control-transparent-bgColor-active, #818b9833); }
.prr-tab:hover { color: var(--fgColor-default, #1f2328); }
.prr-tab:active { background: var(--control-transparent-bgColor-active, #818b9833); }
.prr-convention-head:hover { background: var(--control-transparent-bgColor-hover, #818b981a); }
.prr-convention-head:active { background: var(--control-transparent-bgColor-active, #818b9833); }
button:focus-visible, .prr-textarea:focus-visible, .prr-input:focus-visible, .prr-answer a:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
.prr-button-primary:focus-visible { outline-offset: 2px; }

.prr-anchor { position: relative; display: inline-block; }
.prr-menu { position: fixed; inset: auto; margin: 0; overflow: auto; max-height: calc(100vh - 16px); color: var(--fgColor-default, #1f2328); font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; box-sizing: border-box; width: max-content; min-width: 192px; max-width: min(320px, calc(100vw - 16px)); padding: 8px; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 12px; background: var(--overlay-bgColor, #fff); box-shadow: var(--shadow-floating-small, 0 6px 12px -3px #25292e14, 0 6px 18px 0 #25292e1f); text-align: left; white-space: normal; }
.prr-menu-header, .prr-menu-title { padding: 4px 8px 6px; font-size: 12px; font-weight: 600; color: var(--fgColor-muted, #59636e); }
.prr-menu-footer { padding-left: 8px; padding-right: 8px; font-size: 12px; color: var(--fgColor-muted, #59636e); }
.prr-menu-divided { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }
.prr-menu-item { display: flex; flex-direction: column; align-items: flex-start; width: 100%; padding: 6px 8px; border: 0; border-radius: 6px; background: transparent; color: var(--fgColor-default, #1f2328); font: inherit; text-align: left; cursor: pointer; }
.prr-menu-group { display: flex; flex-direction: column; gap: 4px; }
.prr-menu-item:focus { background: var(--control-transparent-bgColor-hover, #818b981a); }
.prr-menu-label { display: flex; align-items: center; gap: 8px; }
.prr-menu-hint { font-size: 12px; color: var(--fgColor-muted, #59636e); }
.prr-count { padding: 0 6px; border-radius: 2em; background: var(--bgColor-neutral-muted, #818b981f); font-size: 12px; font-weight: 500; }

.prr-dot { width: 8px; height: 8px; border-radius: 50%; }
.prr-dot-improve { background: var(--bgColor-accent-emphasis, #0969da); }
.prr-dot-addressed { background: var(--bgColor-done-emphasis, #8250df); }
.prr-dot-ready { background: var(--bgColor-success-emphasis, #1f883d); }

.prr-label-ai { display: inline-block; padding: 0 7px; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 2em; font-size: 12px; font-weight: 500; line-height: 18px; color: var(--fgColor-muted, #59636e); white-space: nowrap; }
.prr-convention { border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 6px; overflow: hidden; }
.prr-convention-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; width: 100%; padding: 8px 12px; border: 0; background: var(--bgColor-muted, #f6f8fa); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.prr-convention-body { padding: 12px; border-top: 1px solid var(--borderColor-default, #d1d9e0); overflow-wrap: anywhere; }
.prr-convention-body pre { margin: 8px 0 0; padding: 12px; overflow: auto; border-radius: 6px; background: var(--bgColor-muted, #f6f8fa); font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; }

.prr-footer { display: flex; flex-direction: column; gap: 8px; }
.prr-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }

.prr-notice-box { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 8px 12px; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 6px; background: var(--bgColor-muted, #f6f8fa); }
.prr-notice-box p { flex: 1 1 180px; min-width: 0; overflow-wrap: anywhere; }
.prr-error > .prr-icon { color: var(--fgColor-danger, #d1242f); }
.prr-warning > .prr-icon, .prr-submit-check > .prr-icon { color: var(--fgColor-attention, #9a6700); }
.prr-submit-check { display: flex; align-items: center; gap: 8px; }

.prr-note { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 6px; background: var(--bgColor-default, #fff); }
.prr-note-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.prr-note-head .prr-button-icon { margin-left: auto; }
.prr-editor { border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 6px; overflow: hidden; }
.prr-tabs { display: flex; background: var(--bgColor-muted, #f6f8fa); border-bottom: 1px solid var(--borderColor-default, #d1d9e0); }
.prr-tab { margin: 0 0 -1px; padding: 8px 16px; border: 1px solid transparent; border-radius: 6px 6px 0 0; background: transparent; color: var(--fgColor-muted, #59636e); font: inherit; cursor: pointer; }
.prr-tab[aria-selected="true"] { border-color: var(--borderColor-default, #d1d9e0); border-bottom-color: var(--bgColor-default, #fff); background: var(--bgColor-default, #fff); color: var(--fgColor-default, #1f2328); }
.prr-editor-body { padding: 8px; background: var(--bgColor-default, #fff); }
.prr-textarea, .prr-preview { display: block; box-sizing: border-box; width: 100%; min-height: 100px; padding: 8px 12px; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 6px; background: var(--bgColor-default, #fff); color: var(--fgColor-default, #1f2328); font: inherit; resize: vertical; white-space: pre-wrap; overflow-wrap: anywhere; }
.prr-preview { border-color: transparent; }
.prr-help { font-size: 12px; }

.prr-ai + .prr-ai { margin-top: 8px; }
.prr-ai .prr-note-head strong { flex: 0 1 auto; min-width: 0; overflow-wrap: anywhere; }
.prr-ai .prr-textarea, .prr-ai .prr-preview { min-height: 76px; }
.prr-ai .prr-textarea { field-sizing: content; max-height: 240px; }
.prr-line { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; }
.prr-ai .prr-note-head { flex-wrap: nowrap; }
.prr-head-words { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; min-width: 0; }
.prr-head-end { display: flex; gap: 8px; margin-left: auto; }
.prr-ai .prr-head-end .prr-button-icon { margin-left: 0; }
.prr-input { flex: 1 1 200px; box-sizing: border-box; min-width: 0; height: 28px; margin: 0; padding: 0 8px; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 6px; background: var(--bgColor-default, #fff); color: var(--fgColor-default, #1f2328); font: inherit; font-size: 12px; }
.prr-working { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.prr-done > .prr-icon { color: var(--fgColor-success, #1a7f37); }
.prr-spinner { flex: none; box-sizing: border-box; width: 16px; height: 16px; border: 2px solid var(--borderColor-default, #d1d9e0); border-top-color: var(--fgColor-muted, #59636e); border-radius: 50%; animation: prr-spin 0.8s linear infinite; }
@keyframes prr-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .prr-spinner { animation: none; } }
.prr-qa, .prr-fresh { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.prr-qa .prr-note-head { align-self: stretch; flex-wrap: nowrap; justify-content: space-between; }
.prr-answer { white-space: pre-wrap; overflow-wrap: anywhere; }
.prr-answer code, .prr-reply p code, .prr-check code { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 2px 4px; border-radius: 6px; background: var(--bgColor-neutral-muted, #818b981f); }
.prr-answer a { color: var(--fgColor-accent, #0969da); text-decoration: underline; }
.prr-button[aria-disabled="true"] { opacity: 0.6; cursor: default; }
.prr-menu-item[aria-disabled="true"], .prr-menu-item[aria-disabled="true"] .prr-menu-hint { color: var(--fgColor-disabled, #818b98); cursor: default; }

.prr-strip { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; padding: 8px 12px; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 6px; background: var(--bgColor-muted, #f6f8fa); }
.prr-segments { display: flex; flex: 1 1 160px; gap: 2px; height: 8px; min-width: 0; }
.prr-segments-many { gap: 1px; }
.prr-segment { flex: 1 1 0; min-width: 0; background: var(--borderColor-default, #d1d9e0); }
.prr-segment-improve { background: var(--bgColor-accent-emphasis, #0969da); }
.prr-segment-ready { background: var(--bgColor-success-emphasis, #1f883d); }

@media (forced-colors: active) { .prr-segment { background: GrayText; } .prr-segment-ready { background: CanvasText; } .prr-segment-improve { background: Highlight; } }
@media (forced-colors: active) { .prr-tab[aria-selected="true"] { border-bottom-color: Highlight; } }

/* on the page: the parts under a comment and beside GitHub's top buttons */
.prr-reply .prr-actions { align-items: center; }
.prr-reply .prr-button:disabled { opacity: .6; cursor: default; }
.prr-check { display: flex; flex-direction: column; gap: 4px; overflow-wrap: anywhere; }
.prr-answer a { overflow-wrap: anywhere; }
.prr-ai-box > div > div + div { margin-top: 8px; }
.prr-points summary { cursor: pointer; font-weight: 500; }
.prr-points ul { list-style: none; margin: 8px 0 0; padding: 0; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 6px; }
.prr-point { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; }
.prr-point + .prr-point { border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }
.prr-point-words { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.prr-point-words { flex: 1 1 220px; }
.prr-reply .prr-note-head { flex-wrap: nowrap; align-items: baseline; }
.prr-reply .prr-note-head strong { flex: none; white-space: nowrap; }
:host(.prr-block) { display: block; margin: 8px 0; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; text-align: left; white-space: normal; }
:host(.prr-block) > * { margin-top: 8px; }
:host(.prr-block.prr-in-thread) { margin: 8px 12px; }
:host(.prr-page-actions), .prr-page-actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.prr-page-said:empty { display: none; }
`;
  UI.shadow = function (tag, className, ...children) {
    const PRR = root.PRR;
    const host = document.createElement(tag);
    host.className = className;
    const shadow = host.attachShadow({ mode: PRR.config.shadowMode });
    const style = document.createElement('style');
    style.textContent = UI.styles;
    shadow.append(style, ...children.filter(Boolean));
    host.addEventListener('keydown', (event) => event.stopPropagation());     // GitHub's own shortcuts
    return { host, root: shadow };
  };
})(self);
