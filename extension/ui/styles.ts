// The styles of the comment and pull request controls, and the closed shadow root they are drawn in on the page.
// GitHub's own variables colour them, in light and dark. The root is closed because notes, convention text and counts come
// from this computer, and a script of the page must not read them. Every aria id stays inside one root.
// Contract: PRRUI.styles is the CSS; PRRUI.shadow(tag, className, ...children) -> { host, root }.
type PrrShadow = (tag: string, className: string, ...children: (Node | string | null | false | undefined)[]) => { host: HTMLElement; root: ShadowRoot };
interface PrrUi { styles: string; markdownStyles: string; shadow: PrrShadow }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.shadow as PrrShadow | undefined) return;
  // text drawn by ui/markdown.js, here and on the Checks page
  const MD = `.prr-md { overflow-wrap: anywhere; }
.prr-md > * { margin: 0 0 var(--base-size-12, 12px); }
.prr-md > :last-child { margin-bottom: 0; }
.prr-md ul, .prr-md ol { padding-left: var(--base-size-24, 24px); }
.prr-md ul { list-style-type: disc; }
.prr-md li { margin: var(--base-size-4, 4px) 0; }
.prr-md li > ul, .prr-md li > ol { margin: var(--base-size-4, 4px) 0 0; }
.prr-md strong { font-weight: 600; }
.prr-md code { padding: var(--base-size-2, 2px) var(--base-size-4, 4px); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-neutral-muted, #818b981f); font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; }
.prr-md pre { padding: var(--base-size-12, 12px); overflow: auto; border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-muted, #f6f8fa); font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; }
.prr-md li pre, .prr-md li p { margin: var(--base-size-8, 8px) 0 0; }
.prr-md .prr-md-table { overflow-x: auto; }
.prr-md table { border-collapse: collapse; }
.prr-md th, .prr-md td { padding: var(--base-size-4, 4px) var(--base-size-12, 12px); border: 1px solid var(--borderColor-default, #d1d9e0); text-align: left; vertical-align: top; }
.prr-md th { font-weight: 600; }
.prr-md pre code { padding: 0; background: none; font: inherit; }
.prr-md a { color: var(--fgColor-accent, #0969da); text-decoration: underline; }`;
  UI.markdownStyles = MD;
  UI.styles = `:host, .prr-part { font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; color: var(--fgColor-default, #1f2328); }
[hidden] { display: none !important; }
p { margin: 0; }
.prr-icon { display: inline-block; flex: none; fill: currentColor; }
.prr-muted { color: var(--fgColor-muted, #59636e); }
.prr-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.prr-button { display: inline-flex; align-items: center; justify-content: center; gap: var(--base-size-8, 8px); box-sizing: border-box; height: 32px; margin: 0; padding: 0 var(--base-size-12, 12px); border: 1px solid var(--button-default-borderColor-rest, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--button-default-bgColor-rest, #f6f8fa); color: var(--button-default-fgColor-rest, #25292e); font: inherit; font-weight: 500; white-space: nowrap; cursor: pointer; }
.prr-button:where(:not(:disabled, [aria-disabled="true"])):hover { background: var(--button-default-bgColor-hover, #eff2f5); }
.prr-button:where(:not(:disabled, [aria-disabled="true"])):active { background: var(--button-default-bgColor-active, #e6eaef); }
.prr-button-small { height: 28px; padding: 0 var(--base-size-12, 12px); font-size: 12px; }
.prr-button-icon { width: 32px; padding: 0; color: var(--fgColor-muted, #59636e); }
.prr-button-quiet, .prr-button-icon[aria-haspopup] { border-color: transparent; background: transparent; }
.prr-button-primary { border-color: var(--button-primary-borderColor-rest, #1f232826); background: var(--button-primary-bgColor-rest, #1f883d); color: var(--button-primary-fgColor-rest, #fff); }
.prr-button-primary:where(:not(:disabled, [aria-disabled="true"])):hover { background: var(--button-primary-bgColor-hover, #1c8139); }
.prr-button-primary:where(:not(:disabled, [aria-disabled="true"])):active { background: var(--button-primary-bgColor-active, #197935); }
.prr-button-quiet:where(:not(:disabled, [aria-disabled="true"])):hover, .prr-button-icon[aria-haspopup]:where(:not(:disabled, [aria-disabled="true"])):hover { background: var(--control-transparent-bgColor-hover, #818b981a); }
.prr-button-quiet:where(:not(:disabled, [aria-disabled="true"])):active, .prr-button-icon[aria-haspopup]:where(:not(:disabled, [aria-disabled="true"])):active { background: var(--control-transparent-bgColor-active, #818b9833); }
.prr-menu-item:where(:not(:disabled, [aria-disabled="true"])):active { background: var(--control-transparent-bgColor-active, #818b9833); }
.prr-tab:hover { color: var(--fgColor-default, #1f2328); }
.prr-tab:active { background: var(--control-transparent-bgColor-active, #818b9833); }
button.prr-convention-head:hover { background: var(--control-transparent-bgColor-hover, #818b981a); }
button.prr-convention-head:active { background: var(--control-transparent-bgColor-active, #818b9833); }
button:focus-visible, .prr-textarea:focus-visible, .prr-input:focus-visible, .prr-answer a:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
.prr-button-primary:focus-visible { outline-offset: 2px; }

.prr-anchor { position: relative; display: inline-block; }
/* GitHub's muted text is under 4.5:1 on a menu in Dark dimmed, so menus lean it towards the text colour */
.prr-menu { --prr-menu-muted: color-mix(in srgb, var(--fgColor-muted, #59636e) 80%, var(--fgColor-default, #1f2328)); }
.prr-menu .prr-muted { color: var(--prr-menu-muted); }
.prr-menu { position: fixed; inset: auto; margin: 0; overflow: auto; max-height: calc(100vh - 16px); color: var(--fgColor-default, #1f2328); font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; box-sizing: border-box; width: max-content; min-width: 192px; max-width: min(320px, calc(100vw - 16px)); padding: var(--base-size-8, 8px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-large, 12px); background: var(--overlay-bgColor, #fff); box-shadow: var(--shadow-floating-small, 0 6px 12px -3px #25292e14, 0 6px 18px 0 #25292e1f); text-align: left; white-space: normal; }
.prr-menu-header, .prr-menu-title { padding: var(--base-size-4, 4px) var(--base-size-8, 8px) var(--base-size-8, 8px); font-size: 12px; font-weight: 600; color: var(--prr-menu-muted); }
.prr-menu-footer { padding-left: var(--base-size-8, 8px); padding-right: var(--base-size-8, 8px); font-size: 12px; color: var(--prr-menu-muted); }
.prr-menu-divided { margin-top: var(--base-size-8, 8px); padding-top: var(--base-size-8, 8px); border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }
.prr-menu-item { display: flex; flex-direction: column; align-items: flex-start; width: 100%; padding: var(--base-size-8, 8px); border: 0; border-radius: var(--borderRadius-medium, 6px); background: transparent; color: var(--fgColor-default, #1f2328); font: inherit; text-align: left; cursor: pointer; }
.prr-menu-group { display: flex; flex-direction: column; gap: var(--base-size-4, 4px); }
.prr-menu:focus { outline: none; }
.prr-menu-item:where(:not([aria-disabled="true"])):focus { background: var(--control-transparent-bgColor-hover, #818b981a); }
.prr-menu-item[aria-disabled="true"]:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
.prr-menu-label { display: flex; align-items: center; gap: var(--base-size-8, 8px); }
.prr-menu-hint { font-size: 12px; color: var(--prr-menu-muted); }
.prr-count { padding: 0 var(--base-size-6, 6px); border-radius: 2em; background: var(--bgColor-neutral-muted, #818b981f); font-size: 12px; font-weight: 500; }

.prr-dot { width: 8px; height: 8px; border-radius: 50%; }
.prr-dot-improve { background: var(--borderColor-attention-emphasis, #9a6700); }
@media (prefers-color-scheme: dark) { .prr-dot-improve { background: var(--borderColor-attention-emphasis, #9e6a03); } }
.prr-dot-addressed { background: var(--borderColor-done-emphasis, #8250df); }
.prr-dot-ready { background: var(--borderColor-success-emphasis, #1f883d); }
.prr-dot-open { box-sizing: border-box; border: 2px solid var(--fgColor-muted, #59636e); }
.prr-state-done { display: inline-flex; align-items: center; align-self: center; gap: var(--base-size-4, 4px); font-size: 12px; font-weight: 500; line-height: 20px; color: var(--fgColor-done, #8250df); white-space: nowrap; }
.prr-tag-new { flex: none; align-self: center; padding: 0 var(--base-size-8, 8px); border: 1px solid var(--borderColor-accent-emphasis, #0969da); border-radius: 2em; font-size: 12px; font-weight: 500; line-height: 18px; color: var(--fgColor-accent, #0969da); white-space: nowrap; }
.prr-collapsed { display: flex; flex-wrap: wrap; align-items: center; gap: var(--base-size-8, 8px); }
.prr-collapsed > .prr-button { margin-left: auto; }

.prr-label-ai { display: inline-flex; align-items: center; gap: var(--base-size-4, 4px); padding: 0 7px; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 2em; font-size: 12px; font-weight: 500; line-height: 18px; color: var(--fgColor-muted, #59636e); white-space: nowrap; }
.prr-label-ai svg { width: 12px; height: 12px; fill: currentColor; }
.prr-convention { border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); overflow: hidden; }
.prr-convention-head { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--base-size-4, 4px) var(--base-size-8, 8px); box-sizing: border-box; width: 100%; margin: 0; padding: var(--base-size-8, 8px) var(--base-size-12, 12px); border: 0; background: var(--bgColor-muted, #f6f8fa); color: inherit; font: inherit; text-align: left; }
button.prr-convention-head { cursor: pointer; }
div.prr-convention-head { background: transparent; }
.prr-convention-head .prr-icon { margin-top: var(--base-size-2, 2px); }
.prr-convention-head .prr-muted { flex: none; font-size: 12px; line-height: 21px; }
.prr-convention-head strong { flex: 1 1 14ch; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
.prr-convention-head code { padding: var(--base-size-2, 2px) var(--base-size-4, 4px); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-neutral-muted, #818b981f); font: 600 12px ui-monospace, SFMono-Regular, Menlo, monospace; }
.prr-convention-body { padding: var(--base-size-12, 12px); border-top: 1px solid var(--borderColor-default, #d1d9e0); overflow-wrap: anywhere; }
.prr-convention .prr-from { margin: 0; padding: var(--base-size-8, 8px) var(--base-size-12, 12px); border-top: 1px solid var(--borderColor-default, #d1d9e0); color: var(--fgColor-muted, #59636e); font-size: 12px; overflow-wrap: anywhere; }
.prr-convention .prr-from a { color: var(--fgColor-accent, #0969da); text-decoration: underline; }
.prr-convention-body .prr-md ul, .prr-convention-body .prr-md ol { padding-left: var(--base-size-20, 20px); }
.prr-convention-body .prr-md li { margin: 0; }
.prr-convention-body .prr-md li + li { margin-top: var(--base-size-8, 8px); }
.prr-convention-body .prr-md li > ul, .prr-convention-body .prr-md li > ol { margin-top: var(--base-size-8, 8px); }
.prr-more { display: block; margin: var(--base-size-8, 8px) 0 0; padding: 0; border: 0; border-radius: var(--borderRadius-medium, 6px); background: none; color: var(--fgColor-accent, #0969da); font: inherit; font-size: 12px; font-weight: 500; line-height: 24px; cursor: pointer; }
.prr-more:hover { text-decoration: underline; }
.prr-more:active { opacity: 0.8; }
.prr-more:focus-visible { outline-offset: 2px; }
${MD}

.prr-footer { display: flex; flex-direction: column; gap: var(--base-size-8, 8px); }
.prr-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--base-size-8, 8px); }

.prr-notice-box { display: flex; align-items: flex-start; flex-wrap: wrap; gap: var(--base-size-8, 8px); padding: var(--base-size-8, 8px) var(--base-size-12, 12px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-muted, #f6f8fa); }
.prr-notice-box > .prr-icon { margin-top: var(--base-size-6, 6px); }
.prr-notice-box p { flex: 1 1 180px; min-width: 0; padding: 3px 0; line-height: 22px; overflow-wrap: anywhere; }
.prr-notice-box > .prr-button { margin-left: auto; }
.prr-notice-box.prr-error { border-color: var(--borderColor-danger-muted, #ff818266); background: var(--bgColor-danger-muted, #ffebe9); }
.prr-notice-box.prr-warning { border-color: var(--borderColor-attention-muted, #d4a72c66); background: var(--bgColor-attention-muted, #fff8c5); }
.prr-error > .prr-icon { color: var(--fgColor-danger, #d1242f); }
.prr-warning > .prr-icon, .prr-submit-check > .prr-icon { color: var(--fgColor-attention, #9a6700); }
.prr-submit-check { display: flex; align-items: flex-start; gap: var(--base-size-8, 8px); line-height: 20px; }
.prr-submit-check > .prr-icon { flex: none; margin-top: var(--base-size-2, 2px); }
.prr-submit-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--base-size-8, 8px); font-size: 12px; }
.prr-submit-own { flex-basis: 100%; }
.prr-submit-status { color: var(--fgColor-muted, #59636e); }
::host(.prr-submit-help:not([hidden])), ::host(.prr-submit-check-host) { display: block; margin: var(--base-size-8, 8px) 0; }

.prr-note { display: flex; flex-direction: column; gap: var(--base-size-8, 8px); padding: var(--base-size-12, 12px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-default, #fff); }
.prr-note-head { display: flex; align-items: center; flex-wrap: wrap; gap: var(--base-size-8, 8px); }
.prr-note-head .prr-button-icon { margin-left: auto; }
.prr-editor { border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); overflow: hidden; }
.prr-tabs { display: flex; background: var(--bgColor-muted, #f6f8fa); border-bottom: 1px solid var(--borderColor-default, #d1d9e0); }
.prr-tab { margin: 0 0 -1px; padding: var(--base-size-8, 8px) var(--base-size-16, 16px); border: 1px solid transparent; border-radius: var(--borderRadius-medium, 6px) var(--borderRadius-medium, 6px) 0 0; background: transparent; color: var(--fgColor-muted, #59636e); font: inherit; cursor: pointer; }
.prr-tab[aria-selected="true"] { border-color: var(--borderColor-default, #d1d9e0); border-bottom-color: var(--bgColor-default, #fff); background: var(--bgColor-default, #fff); color: var(--fgColor-default, #1f2328); }
.prr-editor-body { background: var(--bgColor-default, #fff); }
.prr-textarea, .prr-preview { display: block; box-sizing: border-box; width: 100%; min-height: 100px; padding: var(--base-size-8, 8px) var(--base-size-12, 12px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-default, #fff); color: var(--fgColor-default, #1f2328); font: inherit; resize: vertical; white-space: pre-wrap; overflow-wrap: anywhere; }
.prr-preview { border-color: transparent; }
.prr-editor .prr-textarea, .prr-editor .prr-preview { border: 0; border-radius: 0; }
.prr-editor:has(.prr-textarea:focus-visible) { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -1px; }
.prr-editor .prr-textarea:focus-visible { outline: none; }
.prr-help { font-size: 12px; }

.prr-ai + .prr-ai { margin-top: var(--base-size-8, 8px); }
.prr-ai .prr-note-head strong { flex: 0 1 auto; min-width: 0; overflow-wrap: anywhere; }
.prr-ai .prr-textarea, .prr-ai .prr-preview { min-height: 76px; }
.prr-ai .prr-textarea { field-sizing: content; max-height: 240px; }
.prr-line { display: flex; flex-wrap: wrap; gap: var(--base-size-8, 8px); margin: 0; }
.prr-ai .prr-note-head { flex-wrap: nowrap; }
.prr-check .prr-note-head { flex-wrap: nowrap; align-items: flex-start; }
.prr-check .prr-note-head > :first-child { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.prr-qa + .prr-qa, .prr-qa-old + .prr-qa, .prr-qa-old + .prr-qa-old { margin-top: var(--base-size-8, 8px); }
.prr-qa-old > .prr-qa { margin-top: var(--base-size-4, 4px); }
.prr-clip { max-height: 240px; overflow: hidden; }
.prr-fresh .prr-note-head { align-self: stretch; justify-content: space-between; }
.prr-line:has(label) { align-items: flex-end; }
.prr-line label { display: flex; flex-direction: column; gap: var(--base-size-4, 4px); flex: 1; min-width: 0; font-weight: 600; }
.prr-line label > input { flex: none; width: 100%; box-sizing: border-box; font-weight: 400; }
.prr-divider { align-self: stretch; margin: var(--base-size-4, 4px) 0; border: 0; border-top: 1px solid var(--borderColor-default, #d1d9e0); }
.prr-reply .prr-actions .prr-remove { margin-right: auto; border-color: transparent; background: transparent; color: var(--fgColor-danger, #d1242f); }
/* the private note, saved and being written: a box like a comment, with its header bar */
.prr-saved, .prr-note.prr-private, .prr-note.prr-private:has(.prr-editor) { border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-default, #fff); }
.prr-private-head { display: flex; flex-wrap: nowrap; align-items: center; gap: var(--base-size-8, 8px); box-sizing: border-box; min-height: 37px; padding: var(--base-size-4, 4px) var(--base-size-4, 4px) var(--base-size-4, 4px) var(--base-size-16, 16px); border-bottom: 1px solid var(--borderColor-default, #d1d9e0); background: var(--bgColor-muted, #f6f8fa); }
.prr-private-head:last-child { border-bottom: 0; }
.prr-saved, .prr-note.prr-private { overflow: clip; }
.prr-private-head > .prr-icon { color: var(--fgColor-muted, #59636e); }
.prr-private-head strong { flex: 1 1 auto; min-width: 0; font-weight: 600; }
.prr-note-text { max-height: 160px; overflow: auto; padding: var(--base-size-12, 12px) var(--base-size-16, 16px); white-space: pre-wrap; overflow-wrap: anywhere; }
.prr-note-text:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
.prr-note.prr-private { gap: var(--base-size-8, 8px); padding: 0; }
.prr-private > :not(.prr-private-head) { margin-left: var(--base-size-8, 8px); margin-right: var(--base-size-8, 8px); }
.prr-private > .prr-actions { margin-bottom: var(--base-size-8, 8px); }
.prr-tip-anchor { position: relative; display: inline-flex; flex: none; }
.prr-tip { position: absolute; right: 100%; top: 50%; translate: 0 -50%; z-index: 1; margin-right: var(--base-size-4, 4px); padding: var(--base-size-4, 4px) var(--base-size-8, 8px); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-emphasis, #25292e); color: var(--fgColor-onEmphasis, #fff); font-size: 12px; white-space: nowrap; visibility: hidden; }
/* reaches over the gap, so the pointer can move onto the tooltip */
.prr-tip::after { content: ""; position: absolute; top: 0; bottom: 0; left: 100%; width: var(--base-size-4, 4px); }
.prr-tip-anchor:hover .prr-tip, .prr-tip-anchor:has(:focus-visible:not([data-prr-quiet])) .prr-tip { visibility: visible; }
.prr-tip-anchor[data-prr-hushed] .prr-tip { visibility: hidden; }
button[data-prr-quiet]:focus-visible { outline: none; }
@media (forced-colors: active) { .prr-tip { border: 1px solid CanvasText; } }
.prr-head-words { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--base-size-8, 8px); min-width: 0; }
.prr-head-end { display: flex; gap: var(--base-size-8, 8px); margin-left: auto; }
.prr-ai .prr-head-end .prr-button-icon { margin-left: 0; }
.prr-ai .prr-button-icon { width: 28px; }
.prr-ai .prr-line { justify-content: flex-end; }
.prr-ai .prr-working .prr-button { margin-left: auto; }
.prr-input { flex: 1 1 200px; box-sizing: border-box; min-width: 0; height: 28px; margin: 0; padding: 0 var(--base-size-12, 12px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-default, #fff); color: var(--fgColor-default, #1f2328); font: inherit; font-size: 12px; }
.prr-working { display: flex; align-items: center; flex-wrap: wrap; gap: var(--base-size-8, 8px); }
.prr-done > .prr-icon { color: var(--fgColor-success, #1a7f37); }
.prr-spinner { flex: none; box-sizing: border-box; width: 16px; height: 16px; border: 2px solid var(--borderColor-default, #d1d9e0); border-top-color: var(--fgColor-muted, #59636e); border-radius: 50%; animation: prr-spin 0.8s linear infinite; }
@keyframes prr-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .prr-spinner { animation: none; } }
.prr-qa, .prr-fresh { display: flex; flex-direction: column; align-items: flex-start; gap: var(--base-size-4, 4px); }
.prr-qa .prr-note-head { align-self: stretch; flex-wrap: nowrap; justify-content: space-between; }
.prr-answer { white-space: pre-wrap; overflow-wrap: anywhere; }
.prr-answer.prr-md { white-space: normal; }
.prr-qa > .prr-md, .prr-fresh > .prr-md { align-self: stretch; min-width: 0; }
.prr-answer pre { contain: inline-size; }
.prr-answer pre code { padding: 0; background: none; }
.prr-answer code, .prr-reply p code, .prr-check code { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; padding: var(--base-size-2, 2px) var(--base-size-4, 4px); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-neutral-muted, #818b981f); }
.prr-answer a { color: var(--fgColor-accent, #0969da); text-decoration: underline; }
.prr-button[aria-disabled="true"] { opacity: 0.6; cursor: default; }
.prr-menu-item[aria-disabled="true"] { cursor: default; }
.prr-menu-item[aria-disabled="true"] .prr-menu-label { color: var(--fgColor-disabled, #818b98); }
.prr-menu-danger, .prr-menu-danger .prr-menu-label { color: var(--fgColor-danger, #d1242f); }
.prr-menu-choice { position: relative; padding-left: var(--base-size-32, 32px); }
.prr-menu-check { position: absolute; left: 8px; top: 8px; display: flex; width: 16px; height: 16px; }
.prr-md code, .prr-convention-head code, .prr-answer code, .prr-reply p code, .prr-check code, .prr-points code { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace; font-size: 12px; }
.prr-tab:first-child[aria-selected="true"] { margin-left: -1px; }
.prr-note:has(.prr-editor) { border-color: transparent; background: var(--bgColor-muted, #f6f8fa); }
a.prr-button:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }

:host(.prr-strip-host) { display: block; position: sticky; z-index: 9; margin-bottom: var(--base-size-16, 16px); white-space: normal; pointer-events: none; }
.prr-strip { display: flex; align-items: center; gap: var(--base-size-8, 8px); box-sizing: border-box; min-height: 40px; padding: 5px var(--base-size-8, 8px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-muted, #f6f8fa); pointer-events: auto; }
/* stuck under GitHub's bar: paint only, so nothing moves when it sticks */
:host([data-prr-stuck]) .prr-strip { border-color: transparent transparent var(--borderColor-default, #d1d9e0); border-radius: 0; background: var(--bgColor-default, #fff); box-shadow: var(--shadow-resting-small, 0 1px 3px #1f23281f); }
/* the second row of classic GitHub's toolbar: that is the box that sticks, so the strip paints nothing of its own */
:host(.prr-strip-host[data-prr-in-bar]) { position: static; flex: 0 0 100%; min-width: 0; margin: 0; }
:host([data-prr-in-bar]) .prr-strip { padding: var(--base-size-8, 8px) 0; border: 0; border-radius: 0; background: none; box-shadow: none; }
.prr-strip > * { flex: none; white-space: nowrap; }
.prr-strip > [hidden], .prr-strip-end > [hidden], .prr-strip .prr-over:not(.prr-strip-count) { display: none; }
.prr-strip > .prr-strip-count.prr-over { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); }
.prr-strip-count, .prr-strip-status { color: var(--fgColor-muted, #59636e); font-size: 12px; font-variant-numeric: tabular-nums; }
.prr-strip > .prr-strip-end { display: flex; align-items: center; gap: var(--base-size-8, 8px); margin-left: auto; }
.prr-strip-buttons { display: inline-flex; gap: var(--base-size-8, 8px); }
.prr-strip-more { display: inline-flex; }
.prr-strip > .prr-strip-bar { display: flex; width: 96px; }
.prr-strip-bar > .prr-segments { flex: 1 1 auto; max-width: none; }
.prr-strip > .prr-strip-bar.prr-over, .prr-strip > .prr-strip-bar[hidden] { display: none; }
.prr-notice-box > .prr-dismiss { align-self: center; width: 28px; padding: 0; }
.prr-notice-box > .prr-button ~ .prr-dismiss { margin-left: 0; }
a.prr-finish-review { text-decoration: none; }
a.prr-finish-review:hover { text-decoration: none; }
.prr-count { min-width: 20px; padding: 0 var(--base-size-6, 6px); border-radius: 2em; background: var(--bgColor-neutral-muted, #818b981f); font-size: 12px; line-height: 20px; text-align: center; box-sizing: border-box; }
.prr-segments { display: flex; flex: 1 1 80px; gap: var(--base-size-2, 2px); height: 8px; min-width: 0; max-width: 320px; border-radius: var(--borderRadius-medium, 6px); overflow: hidden; }
.prr-segments-line { position: relative; gap: 0; }
.prr-segment { flex: 1 1 0; min-width: 0; }
.prr-fill { flex: 0 1 0; min-width: 0; background: var(--borderColor-default, #d1d9e0); }
/* unmarked is hollow and Needs work is striped, so no state rests on colour alone */
.prr-segment, .prr-fill { box-shadow: inset 0 0 0 1px var(--borderColor-emphasis, #818b98); }
.prr-segment-improve { background: repeating-linear-gradient(135deg, var(--borderColor-attention-emphasis, #9a6700) 0 3px, var(--borderColor-attention-muted, #d4a72c66) 3px 5px); box-shadow: none; }
@media (prefers-color-scheme: dark) { .prr-segment-improve { background: repeating-linear-gradient(135deg, var(--borderColor-attention-emphasis, #9e6a03) 0 3px, var(--borderColor-attention-muted, #bb800966) 3px 5px); box-shadow: none; } }
.prr-segment-ready { background: var(--borderColor-success-emphasis, #1f883d); box-shadow: none; }
.prr-segment-at { box-shadow: inset 0 0 0 2px var(--fgColor-default, #1f2328); }
.prr-segment-mark { position: absolute; top: 0; bottom: 0; width: 4px; background: var(--fgColor-default, #1f2328); }
:host([data-prr-waiting]) .prr-strip { visibility: hidden; }
/* the progress tracker in GitHub's bar: 48px of its 52, in one row */
.prr-tracker { display: flex; flex: none; align-items: center; gap: var(--base-size-8, 8px); color: var(--fgColor-default, #1f2328); font: 12px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; white-space: nowrap; }
.prr-tracker [hidden], .prr-tracker[hidden] { display: none; }
.prr-track { position: relative; flex: none; height: 48px; }
.prr-track-label { display: block; height: 24px; line-height: 24px; text-align: center; }
.prr-track-cells { display: flex; height: 24px; }
.prr-tracker .prr-track-cell { position: relative; flex: 1 1 0; min-width: 0; height: 24px; padding: 0; border: 0; border-radius: 0; background: none; }
/* one pill, divided by a pixel of the page: only its ends are round */
.prr-track-cell::before, .prr-track-cells[data-prr-empty]::before { content: ""; position: absolute; inset: var(--base-size-4, 4px) 1px auto 0; height: 8px; background: var(--borderColor-emphasis, #818b98); }
.prr-track-cells[data-prr-empty] { position: relative; }
.prr-track-cells[data-prr-empty]::before { right: 0; border-radius: var(--borderRadius-full, 9999px); opacity: .5; }
.prr-track-cell:first-child::before { border-start-start-radius: var(--borderRadius-full, 9999px); border-end-start-radius: var(--borderRadius-full, 9999px); }
.prr-track-cell:last-child::before { right: 0; border-start-end-radius: var(--borderRadius-full, 9999px); border-end-end-radius: var(--borderRadius-full, 9999px); }
.prr-track-cell.prr-track-done::before, .prr-dot.prr-track-done { background: var(--borderColor-success-emphasis, #1f883d); }
.prr-track-cell.prr-track-work::before, .prr-dot.prr-track-work { background: var(--borderColor-attention-emphasis, #9a6700); }
.prr-dot.prr-track-none { background: var(--borderColor-emphasis, #818b98); }
.prr-track-cell[aria-current]::after { content: ""; position: absolute; inset: 15px 1px auto 0; height: 2px; background: var(--fgColor-default, #1f2328); }
.prr-track-cell:hover::before, .prr-track-cell[data-prr-on]::before { outline: 1px solid var(--fgColor-default, #1f2328); }
.prr-tracker .prr-track-cell:focus-visible { outline: none; }
.prr-track-cell:focus-visible::before { z-index: 1; outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: 1px; }
.prr-track-toggle { display: flex; flex: none; border-radius: var(--borderRadius-medium, 6px); background: var(--controlTrack-bgColor-rest, #e6eaef); }
.prr-tracker .prr-track-mode { gap: var(--base-size-4, 4px); padding: 0 var(--base-size-8, 8px); border-color: transparent; background: none; color: var(--fgColor-muted, #59636e); font-variant-numeric: tabular-nums; }
.prr-tracker .prr-track-mode[aria-pressed="true"] { border-color: var(--controlKnob-borderColor-rest, #818b98); background: var(--controlKnob-bgColor-rest, #fff); color: var(--fgColor-default, #1f2328); font-weight: 600; }
.prr-track-arrows { display: flex; flex: none; gap: var(--base-size-8, 8px); }
.prr-track-arrows .prr-button-icon { width: 28px; padding: 0; color: var(--fgColor-default, #1f2328); }
.prr-tip-below .prr-tip { inset: 100% auto auto 50%; translate: -50% 0; margin: var(--base-size-4, 4px) 0 0; }
.prr-tip-below .prr-tip::after { inset: auto 0 100%; width: auto; height: var(--base-size-4, 4px); }
.prr-tracker:is([data-size="tight"], [data-size="mini"]), .prr-tracker:is([data-size="tight"], [data-size="mini"]) .prr-track-arrows { gap: var(--base-size-4, 4px); }
.prr-tracker:is([data-size="tight"], [data-size="mini"]) .prr-track-mode { padding: 0 var(--base-size-4, 4px); }
.prr-tracker[data-size="mini"] .prr-track-arrows .prr-button-icon { width: 24px; }
/* see-through round the card, so the pointer can cross from the cell to it */
.prr-track-pop { position: fixed; inset: auto; box-sizing: border-box; width: min(400px, calc(100vw - 16px)); margin: 0; padding: var(--base-size-4, 4px) 0; border: 0; background: none; color: var(--fgColor-default, #1f2328); font-size: 14px; line-height: 1.5; white-space: normal; overflow: visible; }
.prr-track-pop:popover-open { display: flex; flex-direction: column; align-items: center; gap: var(--base-size-4, 4px); }
.prr-track-pop[data-prr-up]:popover-open { flex-direction: column-reverse; }
.prr-track-tip { padding: var(--base-size-4, 4px) var(--base-size-8, 8px); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-emphasis, #25292e); color: var(--fgColor-onEmphasis, #fff); font-size: 12px; }
.prr-track-card { box-sizing: border-box; width: 100%; padding: var(--base-size-12, 12px) var(--base-size-16, 16px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-large, 12px); background: var(--overlay-bgColor, #fff); box-shadow: var(--shadow-floating-small, 0 6px 18px #25292e1f); }
.prr-track-card:has(> .prr-track-list) { padding: var(--base-size-8, 8px); }
.prr-track-list { display: flex; flex-direction: column; max-height: min(360px, 60vh); overflow: auto; overscroll-behavior: contain; }
.prr-tracker .prr-track-row { display: block; flex: none; width: 100%; height: auto; padding: var(--base-size-8, 8px); font-weight: 400; line-height: 1.5; text-align: left; white-space: normal; }
.prr-track-who { display: flex; align-items: center; gap: var(--base-size-8, 8px); }
.prr-track-text { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.prr-track-path, .prr-track-where { overflow-wrap: anywhere; }
.prr-track-foot { display: flex; align-items: center; gap: var(--base-size-8, 8px); font-size: 12px; }
.prr-track-foot > .prr-button { flex: none; margin-left: auto; }
.prr-track-card > .prr-track-foot { margin-top: var(--base-size-8, 8px); }
.prr-track-state { display: inline-flex; flex: none; align-items: center; gap: var(--base-size-4, 4px); }
@media (forced-colors: active) {
.prr-track-cell::before, .prr-track-cells[data-prr-empty]::before { forced-color-adjust: none; box-sizing: border-box; border: 1px solid CanvasText; background: Canvas; }
.prr-track-cell.prr-track-done::before { background: CanvasText; }
.prr-track-cell.prr-track-work::before { background: GrayText; }
.prr-track-cell[aria-current]::after { forced-color-adjust: none; background: Highlight; }
.prr-track-tip { border: 1px solid CanvasText; }
}
:host(.prr-said-host) { display: block; position: sticky; z-index: 9; }
:host(.prr-said-host) .prr-page-said { padding: var(--base-size-8, 8px) var(--base-size-16, 16px); }
/* solid, a pixel past each side: files scroll behind it, and a notice's own colour is see-through in dark */
:host(.prr-said-host[data-prr-sticks]) .prr-page-said { background: var(--bgColor-default, #fff); box-shadow: -1px 0 var(--bgColor-default, #fff), 1px 0 var(--bgColor-default, #fff); }
@media (forced-colors: active) { .prr-tab[aria-selected="true"] { border-bottom-color: Highlight; } }

@media (forced-colors: active) {
.prr-button { border-color: ButtonText; }
.prr-button[aria-pressed="true"] { background: Highlight; color: HighlightText; forced-color-adjust: none; }
.prr-button[aria-pressed="true"] .prr-count { background: transparent; }
.prr-menu-item:focus { outline: 2px solid Highlight; outline-offset: -2px; }
.prr-dot { box-sizing: border-box; border: 2px solid CanvasText; }
.prr-dot-ready, .prr-dot-addressed { background: CanvasText; }
}
/* high contrast: an unmarked segment is hollow, and Improve differs from Ready by its stripes, not by colour alone */
@media (forced-colors: active), (prefers-contrast: more) {
.prr-segment, .prr-fill { forced-color-adjust: none; box-sizing: border-box; border: 1px solid CanvasText; background: Canvas; }
.prr-segment-ready { background: CanvasText; }
.prr-segment-improve { background: repeating-linear-gradient(135deg, CanvasText 0 2px, Canvas 2px 4px); }
.prr-segment-at { border: 2px solid Highlight; box-shadow: none; }
.prr-segment-mark { forced-color-adjust: none; background: Highlight; }
}

/* on the page: the parts under a comment and beside GitHub's top buttons */
.prr-reply .prr-actions { align-items: center; }
.prr-reply .prr-button:disabled { opacity: .6; cursor: default; }
.prr-check { display: flex; flex-direction: column; gap: var(--base-size-8, 8px); overflow-wrap: anywhere; }
.prr-check:empty { display: none; }
.prr-reply { gap: var(--base-size-12, 12px); }
.prr-footer:has(~ .prr-ai-box .prr-reply:not(.prr-reply-sent)) { display: none; }
.prr-footer > :empty { display: none; }
.prr-page-actions > p.prr-muted { margin: 0 var(--base-size-8, 8px); font-size: 12px; }
.prr-answer a { overflow-wrap: anywhere; }
.prr-ai-box > div > div + div { margin-top: var(--base-size-12, 12px); }
.prr-points summary { display: flex; align-items: center; gap: var(--base-size-4, 4px); list-style: none; cursor: pointer; font-weight: 500; }
.prr-points summary, .prr-note-head summary, .prr-qa-old summary { min-height: 24px; }
.prr-points summary::-webkit-details-marker { display: none; }
.prr-points[open] summary .prr-icon { transform: rotate(90deg); }
.prr-points ul { list-style: none; margin: var(--base-size-8, 8px) 0 0; padding: 0; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); }
.prr-point { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--base-size-8, 8px); padding: var(--base-size-8, 8px) var(--base-size-12, 12px); }
.prr-point + .prr-point { border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }
.prr-point-words { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.prr-point-words { flex: 1 1 220px; }
.prr-reply .prr-note-head { flex-wrap: nowrap; align-items: center; }
.prr-reply .prr-note-head strong { flex: none; white-space: nowrap; }
:host(.prr-block) { display: flex; flex-direction: column; gap: var(--base-size-12, 12px); margin: var(--base-size-8, 8px) 0; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; text-align: left; white-space: normal; }
:host(.prr-block) > * { margin-top: 0; margin-bottom: 0; }
:host(.prr-block) > :empty { display: none; }
/* a line only screen readers hear takes no room */
:host(.prr-block) > :has(> .prr-sr:only-child) { position: absolute; }
:host(.prr-block) .prr-button { height: 28px; font-size: 12px; }
:host(.prr-block) .prr-button-icon { width: 28px; }
/* a button that wraps onto its own line stays at the right */
.prr-notice-box > .prr-button, .prr-notice-box > .prr-anchor, .prr-working > .prr-button, .prr-line > .prr-button { margin-left: auto; }
:host(.prr-block.prr-in-thread) { margin: var(--base-size-8, 8px) var(--base-size-12, 12px); }
:host(.prr-block.prr-in-comment), :host(.prr-block[data-prr-points]) { margin: 0 var(--base-size-16, 16px) var(--base-size-16, 16px); }
/* the one row of a thread's buttons: in GitHub's Resolve conversation row, or a row that looks like it */
:host(.prr-block.prr-thread) { margin: 0; padding: var(--base-size-8, 8px) var(--base-size-12, 12px); gap: var(--base-size-8, 8px); }
:host(.prr-block.prr-thread) .prr-actions { justify-content: flex-end; margin-left: auto; }
:host(.prr-block.prr-thread.prr-inrow) { padding: 0; margin-left: auto; }
:host(.prr-block.prr-thread.prr-inrow) .prr-actions .prr-button { height: 32px; }
.prr-short > .prr-icon { display: none; }
:host(.prr-block.prr-thread.prr-inrow) :is(.prr-short, .prr-copy .prr-button) { min-width: 32px; padding: 0 var(--base-size-8, 8px); }
:host(.prr-block.prr-thread.prr-inrow) .prr-short > .prr-icon { display: block; }
:host(.prr-block.prr-thread.prr-inrow) :is(.prr-short, .prr-copy .prr-button) > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
:host(.prr-block.prr-thread.prr-wide) { flex: 1 0 100%; }
:host(.prr-block.prr-thread.prr-own) { border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }
:host(.prr-block.prr-thread.prr-joined) { position: relative; z-index: 1; padding-top: 0; padding-bottom: 0; pointer-events: none; }
:host(.prr-block.prr-thread.prr-joined) > * { pointer-events: auto; width: max-content; margin-left: auto; }
/* beside GitHub's reactions the block overlaps their line, so only what it draws takes the pointer */
:host(.prr-block.prr-beside) { pointer-events: none; }
:host(.prr-block.prr-beside) > * { pointer-events: auto; }
:host(.prr-page-actions), .prr-page-actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--base-size-8, 8px); }
:host(.prr-page-actions) > div:empty, .prr-page-actions > div:empty { display: none; }
.prr-page-said:empty { display: none; }
`;
  UI.shadow = function (tag: string, className: string, ...children: (Node | string | null | false | undefined)[]) {
    const PRR = root.PRR;
    const host = document.createElement(tag);
    host.className = className;
    const shadow = host.attachShadow({ mode: PRR.config.shadowMode });
    const style = document.createElement('style');
    style.textContent = UI.styles;
    shadow.append(style, ...children.filter(Boolean) as (Node | string)[]);
    host.addEventListener('keydown', (event) => event.stopPropagation());     // GitHub's own shortcuts
    return { host, root: shadow };
  };
})(self);
