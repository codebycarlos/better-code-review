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
.prr-menu { position: fixed; inset: auto; margin: 0; overflow: auto; max-height: calc(100vh - 16px); color: var(--fgColor-default, #1f2328); font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; box-sizing: border-box; width: max-content; min-width: 192px; max-width: min(320px, calc(100vw - 16px)); padding: var(--base-size-8, 8px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-large, 12px); background: var(--overlay-bgColor, #fff); box-shadow: var(--shadow-floating-small, 0 6px 12px -3px #25292e14, 0 6px 18px 0 #25292e1f); text-align: left; white-space: normal; }
.prr-menu-header, .prr-menu-title { padding: var(--base-size-4, 4px) var(--base-size-8, 8px) var(--base-size-8, 8px); font-size: 12px; font-weight: 600; color: var(--fgColor-muted, #59636e); }
.prr-menu-footer { padding-left: var(--base-size-8, 8px); padding-right: var(--base-size-8, 8px); font-size: 12px; color: var(--fgColor-muted, #59636e); }
.prr-menu-divided { margin-top: var(--base-size-8, 8px); padding-top: var(--base-size-8, 8px); border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }
.prr-menu-item { display: flex; flex-direction: column; align-items: flex-start; width: 100%; padding: var(--base-size-8, 8px); border: 0; border-radius: var(--borderRadius-medium, 6px); background: transparent; color: var(--fgColor-default, #1f2328); font: inherit; text-align: left; cursor: pointer; }
.prr-menu-group { display: flex; flex-direction: column; gap: var(--base-size-4, 4px); }
.prr-menu:focus { outline: none; }
.prr-menu-item:where(:not([aria-disabled="true"])):focus { background: var(--control-transparent-bgColor-hover, #818b981a); }
.prr-menu-item[aria-disabled="true"]:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
.prr-menu-label { display: flex; align-items: center; gap: var(--base-size-8, 8px); }
.prr-menu-hint { font-size: 12px; color: var(--fgColor-muted, #59636e); }
.prr-count { padding: 0 var(--base-size-6, 6px); border-radius: 2em; background: var(--bgColor-neutral-muted, #818b981f); font-size: 12px; font-weight: 500; }

.prr-dot { width: 8px; height: 8px; border-radius: 50%; }
.prr-dot-improve { background: var(--borderColor-accent-emphasis, #0969da); }
.prr-dot-addressed { background: var(--borderColor-done-emphasis, #8250df); }
.prr-dot-ready { background: var(--borderColor-success-emphasis, #1f883d); }

.prr-label-ai { display: inline-flex; align-items: center; gap: var(--base-size-4, 4px); padding: 0 7px; border: 1px solid var(--borderColor-success-emphasis, #1f883d); border-radius: 2em; font-size: 12px; font-weight: 500; line-height: 18px; color: var(--fgColor-success, #1a7f37); white-space: nowrap; }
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
.prr-note-text { max-height: 160px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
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
a.prr-button:focus-visible, .prr-strip-first a:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
.prr-strip-first { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0 var(--base-size-4, 4px); }
.prr-strip-first[hidden] { display: none; }
.prr-strip-first a { display: inline-flex; align-items: center; justify-content: center; min-width: 24px; min-height: 28px; }

:host(.prr-strip-host) { display: block; margin-bottom: var(--base-size-16, 16px); }
.prr-strip { display: flex; align-items: center; flex-wrap: wrap; gap: var(--base-size-8, 8px) var(--base-size-12, 12px); padding: var(--base-size-8, 8px) var(--base-size-12, 12px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-muted, #f6f8fa); }
.prr-strip-end { display: flex; flex-wrap: wrap; align-items: center; gap: var(--base-size-8, 8px); margin-left: auto; min-width: 0; }
.prr-strip-buttons { display: inline-flex; gap: var(--base-size-8, 8px); }
.prr-switch-parts { display: inline-flex; flex-wrap: wrap; justify-content: flex-start; min-width: 0; margin: 0; padding: 0; list-style: none; }
.prr-switch-parts > li { display: flex; }
.prr-switch-parts > li + li { margin-left: -1px; }
.prr-switch-parts > li + li > .prr-button { border-radius: 0 var(--borderRadius-medium, 6px) var(--borderRadius-medium, 6px) 0; }
.prr-switch-parts > li:first-child > .prr-button { border-radius: var(--borderRadius-medium, 6px) 0 0 var(--borderRadius-medium, 6px); }
.prr-switch-parts .prr-strip-swap[aria-current="true"] { position: relative; border-color: var(--borderColor-emphasis, #818b98); background: var(--bgColor-neutral-muted, #818b9833); font-weight: 600; }
.prr-strip-pick { display: inline-flex; }
.prr-strip-help { flex-basis: 100%; font-size: 12px; }
.prr-notice-box > .prr-dismiss { align-self: center; width: 28px; padding: 0; }
.prr-notice-box > .prr-button ~ .prr-dismiss { margin-left: 0; }
.prr-strip > p, .prr-strip-outdated { margin: 0; }
.prr-strip-outdated { color: var(--fgColor-muted, #59636e); }
.prr-strip-first a { color: var(--fgColor-accent, #0969da); text-decoration: underline; }
a.prr-finish-review { text-decoration: none; }
a.prr-finish-review:hover { text-decoration: none; }
.prr-count { min-width: 20px; padding: 0 var(--base-size-6, 6px); border-radius: 2em; background: var(--bgColor-neutral-muted, #818b981f); font-size: 12px; line-height: 20px; text-align: center; box-sizing: border-box; }
.prr-segments { display: flex; flex: 1 1 80px; gap: var(--base-size-2, 2px); height: 8px; min-width: 0; max-width: 320px; border-radius: var(--borderRadius-medium, 6px); overflow: hidden; }
.prr-segments-line { position: relative; gap: 0; }
.prr-segment { flex: 1 1 0; min-width: 0; }
.prr-fill { flex: 0 1 0; min-width: 0; background: var(--borderColor-default, #d1d9e0); }
/* unmarked is hollow and Needs work is striped, so no state rests on colour alone */
.prr-segment, .prr-fill { box-shadow: inset 0 0 0 1px var(--borderColor-emphasis, #818b98); }
.prr-segment-improve { background: repeating-linear-gradient(135deg, var(--borderColor-accent-emphasis, #0969da) 0 3px, var(--borderColor-accent-muted, #54aeff66) 3px 5px); box-shadow: none; }
.prr-segment-ready { background: var(--borderColor-success-emphasis, #1f883d); box-shadow: none; }
.prr-segment-at { box-shadow: inset 0 0 0 2px var(--fgColor-default, #1f2328); }
.prr-segment-mark { position: absolute; top: 0; bottom: 0; width: 4px; background: var(--fgColor-default, #1f2328); }
:host(.prr-strip-host) { container-type: inline-size; }
@container (max-width: 400px) { .prr-strip .prr-switch-parts { flex-direction: column; align-items: stretch; width: max-content; max-width: 100%; } .prr-strip .prr-switch-parts > li + li { margin: -1px 0 0; } }
@container (max-width: 560px) { .prr-strip .prr-step-noun { display: none; } .prr-strip .prr-segments { flex-basis: 100%; max-width: none; } }
:host(.prr-nav-host) { container-type: inline-size; display: block; position: absolute; top: 100%; left: 0; right: 0; white-space: normal; background: var(--bgColor-default, #fff); border-bottom: 1px solid var(--borderColor-default, #d1d9e0); }
:host(.prr-nav-host[data-prr-off]) { visibility: hidden; }
:host(.prr-said-host) { display: block; position: sticky; z-index: 9; }
:host(.prr-said-host) .prr-page-said { padding: var(--base-size-8, 8px) var(--base-size-16, 16px); }
.prr-nav { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--base-size-4, 4px) var(--base-size-8, 8px); padding: var(--base-size-8, 8px) var(--base-size-16, 16px); }
.prr-nav-count { color: var(--fgColor-muted, #59636e); font-size: 12px; font-variant-numeric: tabular-nums; white-space: pre; }
.prr-nav .prr-strip-end { flex: 1 1 auto; justify-content: flex-end; }
@container (max-width: 520px) { .prr-nav .prr-count { min-width: 0; padding: 0; background: transparent; } .prr-nav .prr-strip-end, .prr-nav .prr-strip-buttons { gap: var(--base-size-8, 8px); } }
@container (max-width: 700px) { .prr-nav .prr-step-noun { display: none; } }
.prr-nav-status { color: var(--fgColor-muted, #59636e); font-size: 12px; font-variant-numeric: tabular-nums; }
.prr-nav-status[hidden], .prr-nav-bar[hidden], .prr-nav-copy[hidden], :host([data-prr-no-copy]) .prr-nav-copy { display: none; }
.prr-nav-bar { display: flex; flex: 1 1 0; min-width: 48px; max-width: 200px; }
.prr-nav-bar > .prr-segments { flex: 1 1 auto; max-width: none; }
@container (max-width: 920px) { .prr-nav .prr-nav-copy { display: none; } }
@container (max-width: 860px) { .prr-nav .prr-nav-bar { display: none; } }
@container (max-width: 800px) { .prr-nav .prr-nav-status { display: none; } }
@container (max-width: 580px) { .prr-nav .prr-strip-go { display: none; } }
@container (max-width: 440px) { .prr-nav .prr-nav-total { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
@container (max-width: 400px) { .prr-nav { padding-left: var(--base-size-8, 8px); padding-right: var(--base-size-8, 8px); column-gap: var(--base-size-8, 8px); } }
@media (forced-colors: active) { .prr-tab[aria-selected="true"] { border-bottom-color: Highlight; } }

@media (forced-colors: active) {
.prr-button { border-color: ButtonText; }
.prr-button[aria-pressed="true"] { background: Highlight; color: HighlightText; forced-color-adjust: none; }
.prr-button[aria-pressed="true"] .prr-count { background: transparent; }
.prr-switch-parts .prr-strip-swap[aria-current="true"] { background: Highlight; color: HighlightText; forced-color-adjust: none; }
.prr-switch-parts .prr-strip-swap[aria-current="true"] .prr-count { background: transparent; }
.prr-menu-item:focus { outline: 2px solid Highlight; outline-offset: -2px; }
.prr-dot { box-sizing: border-box; border: 2px solid CanvasText; }
.prr-dot-ready { background: CanvasText; }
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
