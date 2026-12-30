// The styles of the comment and pull request controls, and the closed shadow root they are drawn in on the page.
// GitHub's own variables colour them, in light and dark. The root is closed because notes, convention text and counts come
// from this computer, and a script of the page must not read them. Every aria id stays inside one root.
// Contract: PRRUI.styles is the CSS; PRRUI.shadow(tag, className, ...children) -> { host, root }.
type PrrShadow = (tag: string, className: string, ...children: (Node | string | null | false | undefined)[]) => { host: HTMLElement; root: ShadowRoot };
interface PrrUi { styles: string; shadow: PrrShadow }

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
/* the whole heading is the control: its title is underlined, with no band across the box */
button.prr-convention-head:hover { background: var(--control-transparent-bgColor-hover, #818b981a); }
button:focus-visible, .prr-textarea:focus-visible, .prr-input:focus-visible, .prr-answer a:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
.prr-button-primary:focus-visible { outline-offset: 2px; }

.prr-anchor { position: relative; display: inline-block; }
/* GitHub's muted text is under 4.5:1 on a menu in Dark dimmed, so menus lean it towards the text colour */
.prr-menu { --prr-menu-muted: color-mix(in srgb, var(--fgColor-muted, #59636e) 80%, var(--fgColor-default, #1f2328)); }
.prr-menu .prr-muted { color: var(--prr-menu-muted); }
.prr-menu { position: fixed; inset: auto; margin: 0; overflow: auto; max-height: calc(100vh - 16px); color: var(--fgColor-default, #1f2328); font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; box-sizing: border-box; width: max-content; min-width: 192px; max-width: min(320px, calc(100vw - 16px)); padding: var(--base-size-8, 8px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-large, 12px); background: var(--overlay-bgColor, #fff); box-shadow: var(--shadow-floating-small, 0 6px 12px -3px #25292e14, 0 6px 18px 0 #25292e1f); text-align: left; white-space: normal; }
.prr-menu-header, .prr-menu-title { padding: var(--base-size-4, 4px) var(--base-size-8, 8px) var(--base-size-8, 8px); font-size: 12px; font-weight: 600; color: var(--prr-menu-muted); }
.prr-menu-divided { margin-top: var(--base-size-8, 8px); padding-top: var(--base-size-8, 8px); border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }
.prr-menu-item { display: flex; flex-direction: column; align-items: flex-start; width: 100%; padding: var(--base-size-8, 8px); border: 0; border-radius: var(--borderRadius-medium, 6px); background: transparent; color: var(--fgColor-default, #1f2328); font: inherit; text-align: left; cursor: pointer; }
.prr-menu-group { display: flex; flex-direction: column; gap: var(--base-size-4, 4px); }
/* a section whose rows are all hidden draws no heading, and the next one no line */
.prr-menu-group:not(:has(.prr-menu-item:not([hidden]))) { display: none; }
.prr-menu-group:not(:has(.prr-menu-item:not([hidden]))) + .prr-menu-group { margin-top: 0; padding-top: 0; border-top: 0; }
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
.prr-dot-reply { background: var(--borderColor-accent-emphasis, #0969da); }
.prr-dot-ready { background: var(--borderColor-success-emphasis, #1f883d); }
.prr-dot-draft { box-sizing: border-box; border: 2px dashed var(--fgColor-muted, #59636e); }
.prr-dot-open { box-sizing: border-box; border: 2px solid var(--fgColor-muted, #59636e); }
.prr-state-done { display: inline-flex; align-items: center; align-self: center; gap: var(--base-size-4, 4px); font-size: 12px; font-weight: 500; line-height: 20px; color: var(--fgColor-success, #1a7f37); white-space: nowrap; }
.prr-button[data-status="resolved"] > .prr-icon:first-child { color: var(--fgColor-success, #1a7f37); }
.prr-tag-new { flex: none; align-self: center; padding: 0 var(--base-size-8, 8px); border: 1px solid var(--borderColor-accent-emphasis, #0969da); border-radius: 2em; font-size: 12px; font-weight: 500; line-height: 18px; color: var(--fgColor-default, #1f2328); white-space: nowrap; }

span.prr-label { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--base-size-8, 8px); vertical-align: middle; }
.prr-label-ai, .prr-label-number { display: inline-flex; align-items: center; gap: var(--base-size-4, 4px); box-sizing: border-box; padding: 0 var(--base-size-6, 6px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 2em; font-size: var(--text-body-size-small, 12px); font-weight: 500; line-height: 18px; color: var(--fgColor-muted, #59636e); white-space: nowrap; }
.prr-label-ai svg { width: 12px; height: 12px; fill: currentColor; }
/* inside the number's label, which stays the height of the others: 16px to look at, 24px to press */
:host(.prr-copy-link) { position: relative; display: inline-flex; flex: none; margin-right: -4px; }
:host(.prr-copy-link) .prr-button { position: relative; width: 16px; height: 16px; border: 0; border-radius: 50%; }
:host(.prr-copy-link) .prr-button::before { content: ""; position: absolute; inset: -4px; }
:host(.prr-copy-link) .prr-button svg { width: 12px; height: 12px; }
:host(.prr-copy-link) .prr-button:focus-visible { outline-offset: -1px; }
:host(.prr-copy-link) .prr-button[data-done] { color: var(--fgColor-success, #1a7f37); }
.prr-convention { margin: var(--base-size-8, 8px) 0; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); }
.prr-convention-head { display: flex; align-items: center; gap: var(--base-size-8, 8px); box-sizing: border-box; width: 100%; min-height: 40px; margin: 0; padding: var(--base-size-8, 8px) var(--base-size-12, 12px); border: 0; border-radius: inherit; background: none; color: inherit; font: inherit; text-align: left; }
button.prr-convention-head { cursor: pointer; }
.prr-convention-head > .prr-icon:first-child { flex: none; color: var(--fgColor-accent, #0969da); }
.prr-convention-name { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
.prr-convention-name code { font: 600 13px ui-monospace, SFMono-Regular, Menlo, monospace; }
.prr-convention-private { flex: none; color: var(--fgColor-muted, #59636e); font-size: 12px; }
.prr-convention-head[aria-expanded="true"] > .prr-icon:last-of-type { transform: rotate(180deg); }
.prr-convention-body { padding: 0 var(--base-size-12, 12px) var(--base-size-12, 12px) 36px; overflow-wrap: anywhere; }
.prr-convention-body .prr-from { margin: var(--base-size-8, 8px) 0 0; color: var(--fgColor-default, #1f2328); font-size: 12px; }
.prr-convention-body .prr-from a { color: var(--fgColor-accent, #0969da); text-decoration: underline; }
/* set in overlay.css on the new pages; the header lies on it */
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
/* the field for what should change: a section of the card, its header a bar across it */
/* empty and unused: the size of GitHub's unopened reply box */
/* beside that field its words are the instruction, so the AI box shows no field of its own */
.prr-actions > .prr-lead { margin-right: auto; }
.prr-actions > :has([data-act="improve-comment"]) { margin-left: auto; }
.prr-actions [data-act="improve-comment"] .prr-icon { color: var(--fgColor-attention, #9a6700); }
.prr-ann-tip { box-sizing: border-box; width: max-content; max-width: 320px; padding: var(--base-size-8, 8px) var(--base-size-12, 12px); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-emphasis, #25292e); color: var(--fgColor-onEmphasis, #fff); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (forced-colors: active) { .prr-ann-tip { border: 1px solid CanvasText; } }
.prr-ann-failed { margin: 0; color: var(--fgColor-danger, #d1242f); }
.prr-ann-failed:empty { display: none; }
.prr-ann-editor, .prr-ann-picker { display: flex; flex-direction: column; gap: var(--base-size-8, 8px); margin: var(--base-size-8, 8px) 0; padding: var(--base-size-12, 12px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-default, #ffffff); }
.prr-ann-editor label { font-weight: 600; }
.prr-ann-editor textarea { box-sizing: border-box; width: 100%; padding: var(--base-size-8, 8px) var(--base-size-12, 12px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-default, #ffffff); color: inherit; font: inherit; resize: vertical; }
.prr-ann-help { margin: 0; color: var(--fgColor-muted, #59636e); font-size: 12px; }
.prr-ann-buttons { display: flex; gap: var(--base-size-8, 8px); }
.prr-ann-gap { flex: 1; }
.prr-ann-picker > .prr-button { align-self: flex-start; }
.prr-ann-option { min-height: 24px; padding: var(--base-size-4, 4px) var(--base-size-8, 8px); border: 1px solid transparent; border-radius: var(--borderRadius-medium, 6px); cursor: pointer; overflow-wrap: anywhere; }
.prr-ann-option + .prr-ann-option { margin-top: var(--base-size-4, 4px); }
.prr-ann-option[aria-selected="true"] { border-color: var(--borderColor-attention-emphasis, #9a6700); background: var(--bgColor-attention-muted, #fff8c5); }
.prr-status-new { display: inline-flex; align-items: center; gap: var(--base-size-8, 8px); }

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
:host(.prr-submit-check-host) { display: block; margin: var(--base-size-8, 8px) 0; }

.prr-note { display: flex; flex-direction: column; gap: var(--base-size-8, 8px); padding: var(--base-size-12, 12px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-default, #fff); }
.prr-note-head { display: flex; align-items: center; flex-wrap: wrap; gap: var(--base-size-8, 8px); }
.prr-note-head .prr-button-icon, .prr-note-head > .prr-tip-anchor { margin-left: auto; }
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
.prr-line:has(label) { align-items: flex-end; }
.prr-line label { display: flex; flex-direction: column; gap: var(--base-size-4, 4px); flex: 1; min-width: 0; font-weight: 600; }
.prr-line label > input { flex: none; width: 100%; box-sizing: border-box; font-weight: 400; }
.prr-divider { align-self: stretch; margin: var(--base-size-4, 4px) 0; border: 0; border-top: 1px solid var(--borderColor-default, #d1d9e0); }
.prr-reply .prr-actions .prr-remove { margin-right: auto; border-color: transparent; background: transparent; color: var(--fgColor-danger, #d1242f); }
.prr-tip-anchor { position: relative; display: inline-flex; flex: none; }
.prr-tip { position: absolute; right: 100%; top: 50%; translate: 0 -50%; z-index: 1; margin-right: var(--base-size-4, 4px); padding: var(--base-size-4, 4px) var(--base-size-8, 8px); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-emphasis, #25292e); color: var(--fgColor-onEmphasis, #fff); font-size: 12px; line-height: 1.5; white-space: nowrap; visibility: hidden; }
/* A tooltip that only hides still widens the bar it hangs off, and fit() then drops the button */
.prr-tip:not(:popover-open) { display: none; }
.prr-tip:popover-open { border: 0; overflow: visible; width: max-content; height: max-content; }
/* reaches over the gap, so the pointer can move onto the tooltip */
.prr-tip::after { content: ""; position: absolute; top: 0; bottom: 0; left: 100%; width: var(--base-size-4, 4px); }
/* GitHub's own timing: a short wait, then a fade */
.prr-tip-anchor:hover .prr-tip, .prr-tip-anchor:has(:focus-visible:not([data-prr-quiet])) .prr-tip { visibility: visible; animation: prr-tip-in .1s ease-in .1s both; }
/* after the hover rule, which it has to beat */
.prr-tip-anchor[data-prr-instant] .prr-tip { animation: none !important; }
@keyframes prr-tip-in { from { opacity: 0; } }
.prr-tip-anchor[data-prr-hushed] .prr-tip, .prr-tip-anchor:has(> [aria-expanded="true"]) .prr-tip { visibility: hidden; animation: none; }
button[data-prr-quiet]:focus-visible { outline: none; }
@media (forced-colors: active) { .prr-tip, .prr-tip:popover-open { border: 1px solid CanvasText; } }
.prr-head-words { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--base-size-8, 8px); min-width: 0; }
.prr-head-end { display: flex; gap: var(--base-size-8, 8px); margin-left: auto; }
.prr-ai .prr-head-end .prr-button-icon { margin-left: 0; }
.prr-ai .prr-button-icon { width: 28px; }
.prr-ai .prr-line { justify-content: flex-end; }
.prr-ai .prr-working .prr-button { margin-left: auto; }
.prr-input { flex: 1 1 200px; box-sizing: border-box; min-width: 0; height: 28px; margin: 0; padding: 0 var(--base-size-12, 12px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-default, #fff); color: var(--fgColor-default, #1f2328); font: inherit; font-size: 12px; }
.prr-working { display: flex; align-items: center; gap: var(--base-size-8, 8px); }
.prr-working > span:not(.prr-spinner) { min-width: 0; }
.prr-working > .prr-button { flex: none; }
.prr-done > .prr-icon { color: var(--fgColor-success, #1a7f37); }
.prr-spinner { flex: none; box-sizing: border-box; width: 16px; height: 16px; border: 2px solid var(--borderColor-default, #d1d9e0); border-top-color: var(--fgColor-muted, #59636e); border-radius: 50%; animation: prr-spin 0.8s linear infinite; }
@keyframes prr-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .prr-spinner { animation: none; } }
.prr-answer { white-space: pre-wrap; overflow-wrap: anywhere; }
.prr-answer.prr-md { white-space: normal; }
.prr-answer pre { contain: inline-size; }
.prr-answer pre code { padding: 0; background: none; }
.prr-answer code, .prr-reply p code, .prr-check code { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; padding: var(--base-size-2, 2px) var(--base-size-4, 4px); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-neutral-muted, #818b981f); }
.prr-answer a { color: var(--fgColor-accent, #0969da); text-decoration: underline; }
.prr-button[aria-disabled="true"] { opacity: 0.6; cursor: default; }
.prr-menu-item[aria-disabled="true"] { cursor: default; }
.prr-menu-item[aria-disabled="true"] .prr-menu-label { color: var(--fgColor-disabled, #818b98); }
.prr-menu-choice { position: relative; padding-left: var(--base-size-32, 32px); }
.prr-menu-check { position: absolute; left: 8px; top: 8px; display: flex; width: 16px; height: 16px; }
.prr-md code, .prr-convention-head code, .prr-answer code, .prr-reply p code, .prr-check code, .prr-points code { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace; font-size: 12px; }
.prr-tab:first-child[aria-selected="true"] { margin-left: -1px; }
.prr-note:has(.prr-editor) { border-color: transparent; background: var(--bgColor-muted, #f6f8fa); }
a.prr-button:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }

/* always the top right corner, whatever wraps under the words */
.prr-notice-box:has(> .prr-dismiss) { position: relative; padding-right: var(--base-size-48, 48px); }
.prr-notice-box > .prr-dismiss { position: absolute; top: var(--base-size-8, 8px); right: var(--base-size-8, 8px); width: 28px; padding: 0; }
a.prr-finish-review { text-decoration: none; }
a.prr-finish-review:hover { text-decoration: none; }
.prr-count { min-width: 20px; padding: 0 var(--base-size-6, 6px); border-radius: 2em; background: var(--bgColor-neutral-muted, #818b981f); font-size: 12px; line-height: 20px; text-align: center; box-sizing: border-box; }
/* the progress tracker in GitHub's bar: 48px of its 52, in one row */
.prr-tracker { display: flex; flex: none; align-items: center; gap: var(--base-size-8, 8px); color: var(--fgColor-default, #1f2328); font: 12px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; white-space: nowrap; }
.prr-tracker [hidden], .prr-tracker[hidden] { display: none; }
.prr-track { position: relative; flex: none; height: 48px; }
.prr-track-label { display: block; height: 24px; line-height: 24px; text-align: center; }
.prr-track-cells { display: flex; height: 24px; }
.prr-tracker .prr-track-cell { position: relative; flex: 1 1 0; min-width: 0; height: 24px; padding: 0; border: 0; border-radius: 0; background: none; }
/* one pill, divided by a pixel of the page: only its ends are round. The grey is mixed because GitHub's own is under 3:1 in Dark dimmed */
.prr-track-cell::before, .prr-track-cells[data-prr-empty]::before { content: ""; position: absolute; inset: var(--base-size-4, 4px) 1px auto 0; height: 8px; background: color-mix(in srgb, var(--borderColor-emphasis, #818b98) 85%, var(--fgColor-default, #1f2328)); }
.prr-track-cells[data-prr-empty] { position: relative; }
.prr-track-cells[data-prr-empty]::before { right: 0; border-radius: var(--borderRadius-full, 9999px); opacity: .5; }
.prr-track-cell:first-child::before { border-start-start-radius: var(--borderRadius-full, 9999px); border-end-start-radius: var(--borderRadius-full, 9999px); }
.prr-track-cell:last-child::before { right: 0; border-start-end-radius: var(--borderRadius-full, 9999px); border-end-end-radius: var(--borderRadius-full, 9999px); }
.prr-track-cell.prr-track-done::before, .prr-dot.prr-track-done { background: var(--fgColor-success, #1a7f37); }
.prr-track-cell.prr-track-addressed::before, .prr-dot.prr-track-addressed { background: repeating-linear-gradient(135deg, var(--fgColor-done, #8250df) 0 3px, color-mix(in srgb, var(--fgColor-done, #8250df) 45%, var(--bgColor-default, #fff)) 3px 5px); }
.prr-track-cell.prr-track-work::before, .prr-dot.prr-track-work { background: var(--fgColor-attention, #9a6700); }
.prr-dot.prr-track-none { background: color-mix(in srgb, var(--borderColor-emphasis, #818b98) 85%, var(--fgColor-default, #1f2328)); }
.prr-track-cell[aria-current]::after { content: ""; position: absolute; inset: 15px 1px auto 0; height: 2px; background: var(--fgColor-default, #1f2328); }
.prr-track-cell:hover::before, .prr-track-cell[data-prr-on]::before { outline: 1px solid var(--fgColor-default, #1f2328); }
.prr-tracker .prr-track-cell:focus-visible { outline: none; }
.prr-track-cell:focus-visible::before { z-index: 1; outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: 1px; }
.prr-track-toggle { display: flex; flex: none; border-radius: var(--borderRadius-medium, 6px); background: var(--controlTrack-bgColor-rest, var(--bgColor-neutral-muted, #818b981f)); }
.prr-tracker .prr-track-radio { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; appearance: none; opacity: 0; cursor: pointer; }
.prr-tracker .prr-track-mode:has(:focus-visible) { outline: 2px solid var(--focus-outlineColor, var(--fgColor-accent, #0969da)); outline-offset: -2px; }
.prr-tracker .prr-track-mode { position: relative; gap: var(--base-size-4, 4px); padding: 0 var(--base-size-8, 8px); border-color: transparent; background: none; color: var(--fgColor-muted, #59636e); font-variant-numeric: tabular-nums; }
.prr-tracker .prr-track-mode:not(:has(:checked)):hover { background: var(--control-transparent-bgColor-hover, #818b981a); color: var(--fgColor-default, #1f2328); }
.prr-tracker .prr-track-mode:has(:checked) { border-color: color-mix(in srgb, var(--borderColor-emphasis, #818b98) 85%, var(--fgColor-default, #1f2328)); background: var(--controlKnob-bgColor-rest, var(--bgColor-default, #fff)); color: var(--fgColor-default, #1f2328); font-weight: 600; }
.prr-track-arrows { display: flex; flex: none; gap: var(--base-size-8, 8px); }
.prr-track-arrows .prr-button-icon { width: 28px; padding: 0; color: var(--fgColor-default, #1f2328); }
.prr-tip-below .prr-tip { inset: 100% auto auto 50%; translate: -50% 0; margin: var(--base-size-4, 4px) 0 0; }
.prr-tip-below .prr-tip::after { inset: auto 0 100%; width: auto; height: var(--base-size-4, 4px); }
.prr-tip-above .prr-tip { inset: auto auto 100% 50%; margin: 0 0 var(--base-size-4, 4px); }
.prr-tip-above .prr-tip::after { inset: 100% 0 auto; }
.prr-tracker:is([data-size="tight"], [data-size="mini"], [data-size="bare"]), .prr-tracker:is([data-size="tight"], [data-size="mini"], [data-size="bare"]) .prr-track-arrows { gap: var(--base-size-4, 4px); }
.prr-tracker:is([data-size="tight"], [data-size="mini"], [data-size="bare"]) .prr-track-mode { padding: 0 var(--base-size-4, 4px); }
.prr-tracker:is([data-size="mini"], [data-size="bare"]) .prr-track-arrows .prr-button-icon { width: 24px; }
.prr-tracker:is([data-size="mini"], [data-size="bare"]) .prr-track-mode { gap: var(--base-size-2, 2px); padding: 0 var(--base-size-2, 2px); font-size: 11px; }
.prr-tracker[data-size="bare"] .prr-track-mode { width: 24px; }
.prr-tracker[data-size="bare"] .prr-track-mode > span { display: none; }
/* see-through round the card, so the pointer can cross from the cell to it */
.prr-track-pop { position: fixed; inset: auto; box-sizing: border-box; width: min(400px, calc(100vw - 16px)); margin: 0; padding: var(--base-size-4, 4px) 0; border: 0; background: none; color: var(--fgColor-default, #1f2328); font-size: 14px; line-height: 1.5; white-space: normal; overflow: visible; }
.prr-track-pop:popover-open { display: flex; flex-direction: column; align-items: center; gap: var(--base-size-4, 4px); }
.prr-track-pop[data-prr-up]:popover-open { flex-direction: column-reverse; }
.prr-track-tip { padding: var(--base-size-4, 4px) var(--base-size-8, 8px); border-radius: var(--borderRadius-medium, 6px); background: var(--bgColor-emphasis, #25292e); color: var(--fgColor-onEmphasis, #fff); font-size: 12px; }
.prr-track-card { box-sizing: border-box; width: 100%; padding: var(--base-size-12, 12px) var(--base-size-16, 16px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-large, 12px); background: var(--overlay-bgColor, #fff); box-shadow: var(--shadow-floating-small, 0 6px 18px #25292e1f); }
.prr-track-card .prr-muted { color: color-mix(in srgb, var(--fgColor-muted, #59636e) 80%, var(--fgColor-default, #1f2328)); }
.prr-track-card:has(> .prr-track-list) { padding: var(--base-size-8, 8px); }
.prr-track-list { display: flex; flex-direction: column; max-height: min(360px, 60vh); overflow: auto; overscroll-behavior: contain; }
.prr-tracker .prr-track-row { display: block; flex: none; width: 100%; height: auto; padding: var(--base-size-8, 8px); font-weight: 400; line-height: 1.5; text-align: left; white-space: normal; }
.prr-track-who { display: flex; align-items: center; gap: var(--base-size-8, 8px); }
.prr-track-who:has(> .prr-track-path) { flex-wrap: wrap; }
.prr-track-text { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.prr-track-path, .prr-track-where { overflow-wrap: anywhere; }
.prr-track-change { display: inline-flex; flex: none; align-items: center; gap: var(--base-size-4, 4px); margin-left: auto; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
.prr-track-added { color: var(--fgColor-success, #1a7f37); }
.prr-track-gone { color: var(--fgColor-danger, #d1242f); }
.prr-track-squares { display: inline-flex; gap: var(--base-size-2, 2px); }
.prr-track-squares > span { width: 8px; height: 8px; background: var(--borderColor-default, #d1d9e0); }
.prr-track-squares > [data-kind="done"] { background: var(--fgColor-success, #1a7f37); }
.prr-track-squares > [data-kind="gone"] { background: var(--fgColor-danger, #d1242f); }
.prr-track-foot { display: flex; align-items: center; gap: var(--base-size-8, 8px); font-size: 12px; }
.prr-track-foot > .prr-button { flex: none; margin-left: auto; }
.prr-track-card > .prr-track-foot { margin-top: var(--base-size-8, 8px); }
.prr-track-state { display: inline-flex; flex: none; align-items: center; gap: var(--base-size-4, 4px); }
@media (forced-colors: active) {
.prr-track-cell::before, .prr-track-cells[data-prr-empty]::before { forced-color-adjust: none; box-sizing: border-box; border: 1px solid CanvasText; background: Canvas; }
.prr-track-cell.prr-track-done::before { background: CanvasText; }
.prr-track-squares { display: none; }
.prr-track-cell.prr-track-work::before { background: GrayText; }
.prr-track-cell[aria-current]::after { forced-color-adjust: none; background: Highlight; }
.prr-track-tip { border: 1px solid CanvasText; }
.prr-track-cell:focus-visible::before { outline-color: Highlight; }
.prr-tracker .prr-track-mode:has(:checked) { background: Highlight; color: HighlightText; forced-color-adjust: none; }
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
.prr-dot-ready, .prr-dot-addressed, .prr-dot-reply { background: CanvasText; }
.prr-track-cell::before, .prr-dot.prr-track-none { forced-color-adjust: none; background: GrayText; }
.prr-track-cell.prr-track-done::before, .prr-dot.prr-track-done { forced-color-adjust: none; background: CanvasText; }
.prr-track-cell.prr-track-work::before, .prr-dot.prr-track-work { forced-color-adjust: none; background: Highlight; }
.prr-track-cell.prr-track-addressed::before, .prr-dot.prr-track-addressed { forced-color-adjust: none; background: repeating-linear-gradient(135deg, CanvasText 0 3px, Canvas 3px 5px); }
}

/* on the page: the parts under a comment and beside GitHub's top buttons */
.prr-reply .prr-actions { align-items: center; }
.prr-reply .prr-button:disabled, .prr-footer .prr-button[aria-disabled="true"] { opacity: .6; cursor: default; }
.prr-check { display: flex; flex-direction: column; gap: var(--base-size-8, 8px); overflow-wrap: anywhere; }
.prr-check:empty { display: none; }
.prr-reply { gap: var(--base-size-12, 12px); }
.prr-ai-box:has(.prr-reply:not(.prr-reply-sent)) ~ .prr-footer { display: none; }
.prr-footer > :empty { display: none; }
.prr-page-actions > p.prr-muted { margin: 0 var(--base-size-8, 8px); font-size: 12px; }
.prr-answer a { overflow-wrap: anywhere; }
.prr-ai-box > div > div + div { margin-top: var(--base-size-12, 12px); }
.prr-points summary { display: flex; align-items: center; gap: var(--base-size-4, 4px); list-style: none; cursor: pointer; font-weight: 500; }
.prr-points summary, .prr-note-head summary { min-height: 24px; }
.prr-points summary::-webkit-details-marker { display: none; }
.prr-points[open] summary .prr-icon { transform: rotate(90deg); }
.prr-points ul { list-style: none; margin: var(--base-size-8, 8px) 0 0; padding: 0; border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); }
.prr-point { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--base-size-8, 8px); padding: var(--base-size-8, 8px) var(--base-size-12, 12px); }
.prr-point + .prr-point { border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }
.prr-point-words { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.prr-point-words { flex: 1 1 220px; }
.prr-point .prr-anchor > .prr-tip-anchor > .prr-button { width: 32px; min-width: 32px; height: 32px; padding: 0; justify-content: center; border-radius: var(--borderRadius-medium, 6px); border: 1px solid var(--borderColor-default, #d1d9e0); background: var(--button-default-bgColor-rest, #f6f8fa); color: var(--fgColor-muted, #59636e); }
.prr-point .prr-anchor > .prr-tip-anchor > .prr-button:hover { background: var(--button-default-bgColor-hover, #eff2f5); }
.prr-reply .prr-note-head { flex-wrap: nowrap; align-items: center; }
.prr-reply .prr-note-head strong { flex: none; white-space: nowrap; }
:host(.prr-block) { display: flex; flex-direction: column; gap: var(--base-size-12, 12px); margin: var(--base-size-8, 8px) 0; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; text-align: left; white-space: normal; }
:host(.prr-block) > * { margin-top: 0; margin-bottom: 0; }
:host(.prr-block) > :empty:not(.prr-pops) { display: none; }
/* a line only screen readers hear takes no room */
:host(.prr-block) > :has(> .prr-sr:only-child) { position: absolute; }
:host(.prr-block) .prr-button { height: 28px; font-size: 12px; }
:host(.prr-block) .prr-button-icon { width: 28px; }
/* a button that wraps onto its own line stays at the right */
.prr-notice-box > .prr-button, .prr-notice-box > .prr-tip-anchor, .prr-notice-box > .prr-anchor, .prr-working > .prr-button, .prr-line > .prr-button { margin-left: auto; }
:host(.prr-block[data-prr-points]) { margin: 0 var(--base-size-16, 16px) var(--base-size-16, 16px); }
/* under a comment the block is part of its card: sections from edge to edge, a line between them, no box of their own */
:host(.prr-block:not(.prr-thread):not([data-prr-points])) { margin: var(--base-size-8, 8px) 0 0; gap: 0; }
:host(.prr-block:not(.prr-thread):not([data-prr-points])) > .prr-convention, :host(.prr-block:not(.prr-thread):not([data-prr-points])) .prr-result-box { margin-bottom: var(--base-size-8, 8px); }
:host(.prr-block:not(.prr-thread):not([data-prr-points])) > div:not(.prr-convention, .prr-footer, .prr-ann, .prr-pops) { padding: var(--base-size-8, 8px) var(--base-size-16, 16px); border-top: 1px solid var(--borderColor-default, #d1d9e0); }
:host(.prr-block:not(.prr-thread)) > .prr-footer { padding: var(--base-size-12, 12px) var(--base-size-16, 16px); border-top: 1px solid var(--borderColor-default, #d1d9e0); background: var(--bgColor-muted, #f6f8fa); }
:host(.prr-block) .prr-note { padding: 0; border: 0; border-radius: 0; background: none; }
/* the one row of a thread's buttons: in GitHub's Resolve conversation row, or a row that looks like it */
:host(.prr-block.prr-thread) { margin: 0; padding: var(--base-size-8, 8px) var(--base-size-12, 12px); gap: var(--base-size-8, 8px); }
:host(.prr-block.prr-thread) .prr-actions { justify-content: flex-start; margin-right: auto; }
:host(.prr-block.prr-thread.prr-inrow) { padding: 0; margin-right: auto; }
:host(.prr-block.prr-thread.prr-after-cancel.prr-wide) { order: -1; }
:host(.prr-block.prr-thread) > .prr-ai-box { padding-inline: var(--base-size-4, 4px); }
/* a row of our own is a footer strip, like a comment's */
:host(.prr-block.prr-thread:not(.prr-inrow, .prr-split, .prr-joined)) > .prr-footer { margin: 0 calc(var(--base-size-12, 12px) * -1) calc(var(--base-size-8, 8px) * -1); padding: var(--base-size-8, 8px) var(--base-size-12, 12px); border-top: 1px solid var(--borderColor-default, #d1d9e0); background: var(--bgColor-muted, #f6f8fa); }
/* a strip of our own spans the card, so Improve with AI sits at its right end */
:host(.prr-block.prr-thread:not(.prr-inrow, .prr-split, .prr-joined)) > .prr-footer .prr-actions { margin-right: 0; }
:host(.prr-block.prr-thread:is(.prr-ruled, .prr-own)) > div:empty + .prr-footer { border-top: 0; margin-top: calc(var(--base-size-8, 8px) * -1); }
/* GitHub's row with more of ours than buttons: each part takes a full line above, and our buttons share GitHub's */
:host(.prr-block.prr-thread.prr-split) { display: contents; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; }
:host(.prr-block.prr-thread.prr-split) > :not(.prr-footer) { order: -2; flex: 0 0 100%; min-width: 0; margin-inline: 0; }
:host(.prr-block.prr-thread.prr-split) > .prr-footer { display: contents; }
:host(.prr-block.prr-thread.prr-split) .prr-footer > :not(.prr-actions) { order: -2; flex: 0 0 100%; }
:host(.prr-block.prr-thread.prr-split) .prr-actions { order: -1; margin: 0 auto 0 0; }
:host(.prr-block.prr-thread.prr-split.prr-after-cancel) .prr-actions { order: 0; }
:host(.prr-block.prr-thread.prr-under-input) { margin-top: var(--base-size-8, 8px); }
:host(.prr-block.prr-thread.prr-inrow) .prr-actions .prr-button { height: 32px; }
.prr-footer :is(.prr-short, .prr-agent-anchor .prr-agent-button) { min-width: 32px; padding: 0 var(--base-size-8, 8px); }
.prr-footer :is(.prr-short, .prr-agent-anchor .prr-agent-button) > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
:host(.prr-block.prr-thread.prr-wide) { flex: 1 0 100%; }
:host(.prr-block.prr-thread.prr-own) { border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }
:host(.prr-block.prr-thread.prr-joined) { position: relative; z-index: 1; padding-top: 0; padding-bottom: 0; pointer-events: none; }
:host(.prr-block.prr-thread.prr-joined) > * { pointer-events: auto; width: max-content; margin-left: auto; }
:host(.prr-ann-pen) { display: inline-flex; vertical-align: middle; margin-inline: var(--base-size-4, 4px); pointer-events: auto; }
/* The annotate and agent buttons: one look, GitHub's emoji button. content/block.ts copies that button's colours */
:host .prr-button.prr-react { width: var(--prr-pen, 26px); min-width: var(--prr-pen, 26px); height: var(--prr-pen, 26px); min-height: var(--prr-pen, 26px); padding: 0; border-radius: 100px; justify-content: center; border-color: var(--button-default-borderColor-rest, #d1d9e0); background-color: var(--button-default-bgColor-rest, #f6f8fa); color: var(--fgColor-muted, #59636e); box-shadow: none; }
:host .prr-button.prr-react:hover, :host .prr-button.prr-react[aria-expanded="true"] { background-color: var(--button-default-bgColor-hover, #eff2f5); }
:host .prr-button.prr-react:active { background-color: var(--button-default-bgColor-active, #e6eaef); }
:host(.prr-pops) { display: inline-flex; align-items: center; gap: var(--base-size-8, 8px); vertical-align: middle; margin-inline: var(--base-size-4, 4px); pointer-events: auto; }
:host(.prr-block:not(.prr-thread)) > .prr-pops { align-self: flex-start; margin: var(--base-size-8, 8px) 0; }
:host(.prr-pops) .prr-agent-anchor { display: inline-flex; }
.prr-agent.prr-menu { min-width: min(256px, calc(100vw - 48px)); max-width: calc(100vw - 48px); }
.prr-agent ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: var(--base-size-4, 4px); }
.prr-agent-row { display: flex; align-items: center; gap: var(--base-size-4, 4px); border-radius: var(--borderRadius-medium, 6px); }
.prr-agent-row:hover, .prr-agent-row:focus-within { background: var(--control-transparent-bgColor-hover, #818b981a); }
.prr-agent-run { display: flex; flex: 1; align-items: center; gap: var(--base-size-8, 8px); min-width: 0; min-height: 32px; padding: 5.5px var(--base-size-8, 8px); border: 0; border-radius: var(--borderRadius-medium, 6px); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.prr-agent-run > svg { flex: none; fill: var(--fgColor-muted, #59636e); }
.prr-agent-run[aria-disabled="true"] { cursor: default; opacity: .5; }
.prr-agent-words { display: flex; flex-direction: column; }
.prr-agent-label { display: flex; align-items: center; gap: var(--base-size-8, 8px); }
.prr-agent-row .prr-agent-copy.prr-button { flex: none; width: 28px; min-width: 28px; height: 28px; min-height: 28px; padding: 0; opacity: 0; }
.prr-agent-row:is(:hover, :focus-within) .prr-agent-copy.prr-button { opacity: 1; }
.prr-agent-row:is(:hover, :focus-within) .prr-agent-copy.prr-button[aria-disabled="true"] { opacity: .5; cursor: default; }
@media (hover: none) { .prr-agent-row .prr-agent-copy.prr-button { opacity: 1; } }
.prr-agent-setup { margin: 6px var(--base-size-8, 8px) 2px; padding-top: 6px; border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); font-size: 12px; }
.prr-agent-link { padding: 0; border: 0; background: none; color: var(--fgColor-accent, #0969da); font: inherit; text-decoration: underline; cursor: pointer; }
.prr-agent-button.prr-button-icon { width: auto; min-width: 32px; display: inline-flex; align-items: center; justify-content: center; gap: var(--base-size-4, 4px); padding: 0 var(--base-size-8, 8px); }
.prr-agent-button.prr-square { border-radius: var(--borderRadius-medium, 6px); }
.prr-agent-button.prr-button[data-done] { color: var(--fgColor-success, #1a7f37); }
.prr-menu.prr-menu-bar { min-width: 0; padding: var(--base-size-4, 4px); border-radius: 8px; }
.prr-menu-bar:popover-open { display: flex; gap: 2px; animation: prr-pop .18s cubic-bezier(.2, .9, .3, 1.3); }
.prr-menu-bar .prr-menu-group { flex-direction: row; }
.prr-menu-bar .prr-menu-item { width: auto; flex-direction: row; align-items: center; gap: 6px; min-height: var(--base-size-32, 32px); padding: 6px 10px; white-space: nowrap; }
.prr-menu-bar .prr-menu-hint { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@keyframes prr-pop { from { opacity: 0; transform: translateY(6px) scale(.6); } }
@media (prefers-reduced-motion: reduce) { .prr-menu-bar:popover-open { animation: none; } }
/* beside GitHub's reactions the block overlaps their line, so only what it draws takes the pointer */
:host(.prr-block.prr-beside) { pointer-events: none; }
:host(.prr-block.prr-beside) > * { pointer-events: auto; }
:host(.prr-page-actions), .prr-page-actions { display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--base-size-8, 8px); }
:host(.prr-page-actions) > div:empty, .prr-page-actions > div:empty { display: none; }
/* the narrowest rows of Files changed */
:host(.prr-page-actions:is([data-size="tight"], [data-size="mini"], [data-size="bare"])) { gap: var(--base-size-4, 4px); }
:host(.prr-page-actions:is([data-size="tight"], [data-size="mini"], [data-size="bare"])) .prr-button { padding: 0 var(--base-size-8, 8px); }
:host(.prr-page-actions:is([data-size="mini"], [data-size="bare"])) .prr-button { gap: var(--base-size-2, 2px); padding: 0 var(--base-size-4, 4px); }
/* the triangle has 4px of nothing at either side */
:host(.prr-page-actions:is([data-size="mini"], [data-size="bare"])) .prr-button > .prr-icon + .prr-icon { margin-inline: calc(var(--base-size-4, 4px) * -1); }
.prr-page-said:empty { display: none; }
/* one commit block everywhere (content/agent.ts) */
.prr-commits { list-style: none; margin: var(--base-size-8, 8px) 0 0; padding: 0; }
.prr-commit { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--base-size-12, 12px); padding: var(--base-size-8, 8px) var(--base-size-8, 8px); margin-top: var(--base-size-6, 6px); border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); }
.prr-commit-text { min-width: 0; overflow-wrap: anywhere; }
.prr-commit a:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: 2px; }
.prr-commit-description { margin: var(--base-size-4, 4px) 0 0; white-space: pre-line; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.prr-commit-open { flex: none; }
/* the result of an agent action, under its comment */
.prr-result-box { border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: var(--borderRadius-medium, 6px); padding: var(--base-size-8, 8px) var(--base-size-12, 12px); margin-block: var(--base-size-8, 8px); }
.prr-result-head { display: flex; align-items: center; gap: var(--base-size-8, 8px); margin: 0; }
.prr-result-head button:last-child { margin-left: auto; }
.prr-result-bad.prr-result-box, .prr-result-box.prr-result-bad { border-color: var(--borderColor-danger-muted, #ff818266); }
.prr-result-head.prr-result-done > .prr-icon { fill: var(--fgColor-success, #1a7f37); }
.prr-result-head.prr-result-bad > .prr-icon { fill: var(--fgColor-danger, #d1242f); }
.prr-result-head.prr-result-info > .prr-icon { fill: var(--fgColor-muted, #59636e); }
.prr-result-box > * + p, .prr-result-box > * + details { margin: var(--base-size-8, 8px) 0 0; }
.prr-result-box .prr-working > .prr-result-time { margin-left: auto; color: var(--fgColor-muted, #59636e); font-variant-numeric: tabular-nums; }
.prr-result-box .prr-working > .prr-result-time + .prr-button { margin-left: 0; }
.prr-commit-title { display: block; font-weight: 600; color: var(--fgColor-default, #1f2328); text-decoration: none; }
.prr-commit-hash code { font-size: 12px; color: var(--fgColor-accent, #0969da); }
.prr-commit-open { display: inline-flex; align-items: center; gap: var(--base-size-4, 4px); text-decoration: none; }
.prr-point > .prr-result-box { flex-basis: 100%; grid-column: 1 / -1; }
.prr-bulk-failed { color: var(--fgColor-danger, #d1242f); font-size: 12px; }
.prr-added-reply { margin: var(--base-size-8, 8px) var(--base-size-16, 16px); overflow-wrap: anywhere; }
.prr-result-private { font-size: var(--text-body-size-small, 12px); font-weight: 400; color: var(--fgColor-muted, #59636e); }
.prr-result-text { overflow-wrap: anywhere; }
`;
  // Tooltips go in the top layer: GitHub's sticky bars cover or clip anything that is not
  function liftTips(shadow: ShadowRoot) {
    const tipOf = (event: Event) => {
      const anchor = event.target instanceof Element ? event.target.closest<HTMLElement>('.prr-tip-anchor') : null;
      const tip = anchor?.querySelector<HTMLElement>(':scope > .prr-tip');
      return anchor && tip ? { anchor, tip } : null;
    };
    const place = (anchor: HTMLElement, tip: HTMLElement) => {
      const at = anchor.getBoundingClientRect(), below = anchor.classList.contains('prr-tip-below');
      const clamp = (n: number, size: number, max: number) => Math.max(4, Math.min(n, max - size - 4));
      const left = below ? at.left + (at.width - tip.offsetWidth) / 2 : at.left - tip.offsetWidth - 4;
      const top = anchor.classList.contains('prr-tip-above') ? at.top - tip.offsetHeight - 4 : below ? at.bottom + 4 : at.top + (at.height - tip.offsetHeight) / 2;
      Object.assign(tip.style, { left: clamp(left, tip.offsetWidth, document.documentElement.clientWidth) + 'px', top: top + 'px' });
    };
    ['pointerover', 'focusin'].forEach((type) => shadow.addEventListener(type, (event) => {
      const found = tipOf(event);
      if (!found || !found.anchor.isConnected) return;
      const { anchor, tip } = found;
      if (!tip.matches(':popover-open')) {
        tip.popover = 'manual';
        Object.assign(tip.style, { position: 'fixed', right: 'auto', bottom: 'auto', margin: '0', translate: 'none' });
        tip.showPopover();
        const gone = () => { if (tip.matches(':popover-open')) { tip.hidePopover(); UI.kit.tipOut(); } };
        window.addEventListener('scroll', gone, { capture: true, once: true, passive: true });
      }
      place(anchor, tip);
      const from = (event as MouseEvent).relatedTarget;
      if (!(from instanceof Node && anchor.contains(from))) anchor.toggleAttribute('data-prr-instant', UI.kit.tipIn(100, anchor));
    }));
    ['pointerout', 'focusout'].forEach((type) => shadow.addEventListener(type, (event) => {
      const found = tipOf(event), to = (event as MouseEvent).relatedTarget;
      if (!found || (to instanceof Node && found.anchor.contains(to))) return;
      const { anchor, tip } = found;
      if (!anchor.matches(type === 'focusout' ? ':hover' : ':focus-within') && tip.matches(':popover-open')) {
        tip.hidePopover();
        UI.kit.tipOut();
      }
    }));
  }
  UI.shadow = function (tag: string, className: string, ...children: (Node | string | null | false | undefined)[]) {
    const PRR = root.PRR;
    const host = document.createElement(tag);
    host.className = className;
    const shadow = host.attachShadow({ mode: PRR.config.shadowMode });
    const style = document.createElement('style');
    style.textContent = UI.styles;
    shadow.append(style, ...children.filter(Boolean) as (Node | string)[]);
    liftTips(shadow);
    host.addEventListener('keydown', (event) => event.stopPropagation());     // GitHub's own shortcuts
    return { host, root: shadow };
  };
})(self);
