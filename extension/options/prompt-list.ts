// The Prompts part of Preferences: every prompt in lib/prompts.js, folded, with its placeholders, Save and Reset.
// Only a changed text is stored, under settings.prompts by id.
'use strict';
declare var PRR_PROMPT_LIST: {
  draw(into: HTMLElement, ai: HTMLElement, running: () => Promise<boolean>): void;
  fill(prompts: PrrTexts): void;
  follow(now: PrrTexts): void;
  unsaved(): boolean;
  label(id: string): string;
};
(function () {
  const PROMPTS = self.PRR_PROMPTS;
  const el = PRR.el;
  const toast = (text: string) => self.PRRUI.toast.show(text);
  const EXAMPLE = 'https://github.com/owner/repo/pull/123';
  const SETTINGS_FILE = '~/.config/ai-pr-review/settings.json';
  let held: PrrTexts = {};          // the changed prompts, as saved
  const rows: { info: PrrPromptInfo; box: HTMLTextAreaElement; draw(): void; mark(): void }[] = [];

  const current = (prompts: PrrTexts, id: string) => prompts[id] ?? PROMPTS.defaults[id]!;
  const label = (id: string) => {
    if (id === 'review') return 'AI review prompt';
    const info = PROMPTS.list.find((p) => p.id === id);
    return 'prompt “' + (info ? info.name : id) + '”';
  };

  function button(id: string, text: string, kind?: string) {
    const node = self.PRRUI.kit.button(text, { id, class: 'prrui-btn' });
    if (kind) node.dataset.kind = kind;
    return node;
  }
  const line = (id: string, className: string, text = '') => {
    const node = el('p', className, text);
    if (id) node.id = id;
    return node;
  };

  // the folder prompt is shown, and copied, under Repository folders
  function folders() {
    const shown = document.getElementById('folder-prompt');
    if (shown) shown.textContent = PROMPTS.text('folders', { settings_file: SETTINGS_FILE }, held);
  }

  function row(info: PrrPromptInfo, running: () => Promise<boolean>) {
    const base = 'prompt-' + info.id, review = info.id === 'review';
    const fold = el('details', 'opt-item') as HTMLDetailsElement;
    const summary = el('summary', 'opt-group-name');
    // the same chevron as the rows written in options.html
    summary.appendChild(document.querySelector('svg.opt-chev')!.cloneNode(true));
    const name = el('span', '', info.name), changed = el('span', 'opt-value', '');
    name.id = 'h-' + base;
    changed.id = base + '-changed';
    summary.append(name, changed);
    const panel = el('div', 'opt-panel');

    const box = el('textarea', 'opt-input opt-prompt') as HTMLTextAreaElement;
    box.id = base;
    box.rows = info.text.length > 300 ? 12 : info.text.length > 100 ? 6 : 3;
    box.spellcheck = true;
    box.setAttribute('aria-labelledby', 'h-' + base);
    const problemLine = line(base + '-error', 'opt-error');
    problemLine.setAttribute('role', 'alert');
    const described = [base + '-error'];

    if (review) {
      panel.append(line(base + '-help', 'opt-muted', 'Your request to the AI reviewer, sent each time you start an AI review. The reviewer may add its own instructions. Its comments wait in your pending review until you submit it.'));
      described.unshift(base + '-help');
    }
    if (info.fixed) {
      panel.append(line(base + '-fixed', 'opt-muted opt-small', info.fixed));
      described.unshift(base + '-fixed');
    }
    box.setAttribute('aria-describedby', described.join(' '));
    panel.append(box);

    const count = el('span', 'opt-muted opt-small', '');
    count.id = base + '-count';
    if (info.holds.length) {
      const list = el('ul', 'opt-holds');
      info.holds.forEach(([hold, insert, meaning]) => {
        const item = el('li', '', ''), add = button(base + '-insert-' + hold, insert);
        add.addEventListener('click', () => {
          box.setRangeText('{{' + hold + '}}', box.selectionStart, box.selectionEnd, 'end');
          box.focus();
          box.dispatchEvent(new Event('input'));
        });
        item.append(add, el('span', 'opt-muted opt-small', '{{' + hold + '}}: ' + meaning));
        list.append(item);
      });
      panel.append(list, line('', 'opt-muted opt-small', 'To write a placeholder as plain text, put \\ before it.'));
    }
    panel.append(count, problemLine);

    const preview = el('div', 'opt-preview'), sent = el('div', '', '');
    if (review) {
      sent.id = 'preview';
      preview.append(el('h3', 'opt-h3', 'What is sent'), sent);
      panel.append(preview);
    }

    const undo = button(base + '-undo', 'Undo reset'), reset = button(base + '-reset', 'Reset to default'), save = button(base + '-save', 'Save', 'primary');
    undo.hidden = true;
    const actions = el('div', 'opt-actions');
    actions.append(undo, reset, save);
    panel.append(actions);
    fold.append(summary, panel);

    const draw = () => {
      const text = box.value, problem = PROMPTS.error(info.id, text);
      count.textContent = text.length.toLocaleString('en-GB') + ' / ' + PROMPTS.LIMIT.toLocaleString('en-GB');
      problemLine.textContent = problem;
      box.setAttribute('aria-invalid', String(Boolean(problem)));
      if (review) {
        sent.textContent = problem ? '' : PROMPTS.fill(text, { pr_url: EXAMPLE });
        preview.hidden = Boolean(problem);
      }
    };
    const mark = () => { changed.textContent = held[info.id] === undefined ? '' : 'Changed'; };

    let before = '';
    box.addEventListener('input', () => { undo.hidden = true; draw(); });
    reset.addEventListener('click', () => {
      if (box.value !== info.text) { before = box.value; undo.hidden = false; }
      box.value = info.text;
      draw();
      toast('Default text restored. Select Save to use it.');
    });
    undo.addEventListener('click', () => {
      box.value = before;
      draw();
      undo.hidden = true;
      toast('Your prompt is back.');
      box.focus();
    });
    save.addEventListener('click', async () => {
      undo.hidden = true;
      const text = box.value;
      if (PROMPTS.error(info.id, text)) { draw(); box.focus(); return; }
      // read again, so a prompt saved from another tab is kept
      const prompts = { ...(await self.PRR_SETTINGS.read()).prompts };
      if (text === info.text) delete prompts[info.id]; else prompts[info.id] = text;
      await self.PRR_SETTINGS.write({ prompts });
      held = prompts;
      mark();
      folders();
      toast(review && (await running()) ? 'Saved. An AI review is running and keeps the old prompt. The next one uses this.' : 'Saved.');
    });

    rows.push({ info, box, draw, mark });
    return fold;
  }

  function draw(into: HTMLElement, ai: HTMLElement, running: () => Promise<boolean>) {
    Array.from(new Set(PROMPTS.list.map((p) => p.group))).forEach((group) => {
      const list = el('div', 'opt-list opt-block');
      PROMPTS.list.filter((p) => p.group === group).forEach((info) => list.append(row(info, running)));
      const target = group === 'Sent to your AI' ? ai : into;
      target.append(el('h3', 'opt-h3', group === 'Preferences' ? 'Copy prompt button in Preferences' : group), list);
    });
  }

  function fill(prompts: PrrTexts) {
    held = prompts;
    rows.forEach((r) => { r.box.value = current(held, r.info.id); r.draw(); r.mark(); });
    folders();
  }

  // saved somewhere else: boxes nobody has typed in follow
  function follow(now: PrrTexts) {
    const was = held;
    held = now;
    rows.forEach((r) => {
      if (r.box.value === current(was, r.info.id) && current(now, r.info.id) !== r.box.value) { r.box.value = current(now, r.info.id); r.draw(); }
      r.mark();
    });
    folders();
  }

  const unsaved = () => rows.some((r) => r.box.value !== current(held, r.info.id));

  self.PRR_PROMPT_LIST = { draw, fill, follow, unsaved, label };
})();
