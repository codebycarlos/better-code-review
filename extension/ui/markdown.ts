// Text a reviewer wrote, drawn as paragraphs, lists, tables, headings, code blocks, emphasis, inline code and https links.
// It builds elements and sets their text, so markup inside the text stays text.
// Contract: PRRUI.markdown(text) -> <div class="prr-md">; PRRUI.markdown.inline(parent, text) -> parent.
type PrrMarkdown = ((value: unknown) => HTMLDivElement) & {
  inline<T extends Node & ParentNode>(parent: T, text: string, depth?: number): T;
};
interface PrrUi { markdown: PrrMarkdown }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.markdown as PrrMarkdown | undefined) return;
  const MAX = 20000;
  // a backtick run with another backtick later on the line is inline code, not a fence
  const FENCE = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;
  const ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
  const HEADING = /^#{1,6}\s+(.*)$/;
  // 1-2 code, 3 bold, 4-5 emphasis, 6-7 link
  const INLINE = /(`+)([^`\n](?:[^\n]*?[^`\n])??)\1(?!`)|\*\*([^\n]+?)\*\*(?!\*)|(?<![\w*])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![\w*])|(?<!\w)_([^\s_](?:[^_\n]*[^\s_])?)_(?!\w)|\[([^\]\n]{1,300})\]\(((?:[^\s()]|\([^\s()]*\)){1,2000})\)/g;
  const ROW = /^\s*\|.*\|\s*$/;
  const RULE = /^\s*\|[\s:|-]*-[\s:|-]*\|\s*$/;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string | null) => { const node = document.createElement(tag); if (text != null) node.textContent = text; return node; };

  function inline<T extends Node & ParentNode>(parent: T, text: string, depth = 0): T {
    if (depth > 4) { parent.append(text); return parent; }
    let from = 0;
    for (const m of text.matchAll(INLINE)) {
      parent.append(text.slice(from, m.index));
      from = m.index! + m[0].length;
      if (m[1]) parent.append(make('code', m[2]));
      else if (m[3]) parent.append(inline(make('strong'), m[3], depth + 1));
      else if (m[4] || m[5]) parent.append(inline(make('em'), m[4] || m[5], depth + 1));
      else if (!m[7]!.startsWith('https://')) inline(parent, m[6], depth + 1);
      else {
        const link = inline(make('a'), m[6], depth + 1);
        link.href = m[7];
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        parent.append(link);
      }
    }
    parent.append(text.slice(from));
    return parent;
  }

  function codeBlock(lines: string[], at: number) {
    const mark = FENCE.exec(lines[at])![1];
    const indent = /^\s*/.exec(lines[at])![0].length;
    const code: string[] = [];
    let next = at + 1;
    while (next < lines.length && !(lines[next].trim().startsWith(mark) && !lines[next].trim().replace(/[`~]/g, ''))) {
      code.push(lines[next].replace(new RegExp('^\\s{0,' + indent + '}'), ''));
      next += 1;
    }
    const pre = make('pre');
    pre.tabIndex = 0;
    pre.append(make('code', code.join('\n')));
    return { pre, next: next + 1 };
  }

  function table(rows: string[]) {
    const cells = (row: string) => row.trim().slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
    const box = make('div'), node = make('table');
    box.className = 'prr-md-table';
    box.tabIndex = 0;
    rows.filter((row, at) => at !== 1).forEach((row, at) => {
      const tr = make('tr');
      for (const cell of cells(row)) tr.append(inline(make(at ? 'td' : 'th'), cell));
      node.append(tr);
    });
    box.append(node);
    return box;
  }

  function draw(value: unknown) {
    const out = make('div');
    out.className = 'prr-md';
    const lines = String(value || '').slice(0, MAX).replace(/\r\n?/g, '\n').split('\n');
    let words: string[] = [];          // the lines of the open paragraph or list item
    let lists: { indent: number; tag: string; node: HTMLElement; item: HTMLLIElement | null }[] = [];          // the open lists, outermost first: { indent, tag, node, item }
    let blank = false;
    const flush = () => {
      if (words.length) {
        const last = lists[lists.length - 1];
        if (last) inline(last.item!, words.join(' '));
        else out.append(inline(make('p'), words.join(' ')));
      }
      words = [];
    };
    const place = (node: Node, inside: boolean) => { flush(); if (!inside) lists = []; (lists.length ? lists[lists.length - 1].item! : out).append(node); };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) { flush(); blank = true; continue; }
      const indented = /^\s/.test(line);
      const item = ITEM.exec(line), heading = HEADING.exec(line);
      if (FENCE.test(line)) {
        const { pre, next } = codeBlock(lines, i);
        place(pre, indented);
        i = next - 1;
      } else if (ROW.test(line) && RULE.test(lines[i + 1] || '')) {
        let end = i;
        while (ROW.test(lines[end] || '')) end += 1;
        place(table(lines.slice(i, end)), indented);
        i = end - 1;
      } else if (item) {
        flush();
        const indent = item[1].length, tag = /\d/.test(item[2]) ? 'ol' : 'ul';
        while (lists.length && indent < lists[lists.length - 1].indent) lists.pop();
        let last = lists[lists.length - 1];
        if (last && indent <= last.indent + 1 && last.tag !== tag) { lists.pop(); last = lists[lists.length - 1]; }
        if (!last || indent > last.indent + 1) {
          const node = make(tag);
          if (tag === 'ol') (node as HTMLOListElement).start = parseInt(item[2], 10);
          (last ? last.item! : out).append(node);
          lists.push({ indent, tag, node, item: null });
        }
        const list = lists[lists.length - 1];
        list.item = make('li');
        list.node.append(list.item);
        words = [item[3]];
      } else if (heading) {
        const p = make('p');
        p.append(inline(make('strong'), heading[1]));
        place(p, false);
      } else if (blank && lists.length && indented) {
        place(inline(make('p'), line.trim()), true);
      } else {
        if (blank) { flush(); lists = []; }
        words.push(line.trim());
      }
      blank = false;
    }
    flush();
    return out;
  }

  UI.markdown = Object.assign(draw, { inline });
})(self);
