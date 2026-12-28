// What is wrong with the layout of our controls on the page as it stands: run inside the page by layout-walk.spec.ts.
'use strict';

// saved: for a page without GitHub's CSS, where neighbours are judged only between our controls, and against Resolve conversation
function faults(saved?: boolean): string[] {
  const GAP = 4;
  const CONTROL = 'button, a[href], input:not([type="hidden"]), select, textarea, summary';
  const found: string[] = [];
  const all: Element[] = [];
  const walk = (root: ParentNode) => root.querySelectorAll('*').forEach((n) => { all.push(n); if (n.shadowRoot) walk(n.shadowRoot); });
  walk(document);
  const up = (n: Element): Element | null => n.parentElement || ((n.getRootNode() as ShadowRoot).host || null);
  const chain = (n: Element) => { const out: Element[] = []; for (let at: Element | null = n; at; at = up(at)) out.push(at); return out; };
  const ours = (n: Element) => chain(n).some((a) => /(^|\s)prr-/.test(a.getAttribute('class') || ''));
  const seen = (n: Element) => {
    const r = n.getBoundingClientRect();
    // a shut <details> keeps a box for what it hides
    if (r.width < 3 || r.height < 3 || !(n as HTMLElement).checkVisibility()) return false;
    return chain(n).every((a) => { const c = getComputedStyle(a); return c.visibility !== 'hidden' && c.opacity !== '0' && c.clipPath !== 'inset(50%)'; });
  };
  const name = (n: Element) => (n.getAttribute('aria-label') || (n.textContent || '').trim() || n.getAttribute('placeholder') || n.localName).replace(/\s+/g, ' ').slice(0, 40);
  const controls = all.filter((n) => n.matches(CONTROL) && seen(n));
  // a menu, a segmented control and a tab list are one control made of parts
  const set = (n: Element) => chain(n).find((a) => a.matches('[role="menu"], .prr-segments, .prr-switch-parts, .prr-track-cells, .prr-track-toggle, .prr-track-list, [role="tablist"], nav'));
  // text links sit in sentences
  const inline = (n: Element) => n.localName === 'a' && getComputedStyle(n).display === 'inline';
  const line = (a: Element, side: string) => { const c = getComputedStyle(a); return parseFloat(c.getPropertyValue('border-' + side + '-width')) > 0 && c.getPropertyValue('border-' + side + '-style') !== 'none' && !/, 0\)$|transparent/.test(c.getPropertyValue('border-' + side + '-color')); };
  // a row or field as wide as its bordered box is a part of that box (a list row, the text box of an editor)
  const boxOf = (n: Element) => chain(n).slice(1).find((a) => line(a, 'left') && line(a, 'right'));
  const full = (n: Element) => { const b = boxOf(n); if (!b) return null; const r = n.getBoundingClientRect(), s = b.getBoundingClientRect(); return r.left - s.left < 2 && s.right - r.right < 2 ? b : null; };
  // a floating layer lies over the page by design
  const layer = (n: Element) => chain(n).find((a) => /fixed|absolute|sticky/.test(getComputedStyle(a).position) || a.matches('[popover]'));

  // GitHub's Resolve conversation is judged too: a row of ours moves it
  controls.filter((n) => (ours(n) || /^(Resolve|Unresolve) conversation$/.test(name(n))) && !inline(n)).forEach((a) => {
    const r = a.getBoundingClientRect();
    controls.forEach((b) => {
      if (a === b || chain(a).includes(b) || chain(b).includes(a) || inline(b) || layer(a) !== layer(b)) return;
      if ((set(a) && set(a) === set(b)) || (saved && !ours(b) && !/^(Resolve|Unresolve) conversation$/.test(name(b)))) return;
      // rows of one list, and an editor's tabs over its text box
      const part = full(a) || full(b);
      if (part && chain(a).includes(part) && chain(b).includes(part) && ((full(a) && full(b)) || a.matches('[role="tab"]') || b.matches('[role="tab"]'))) return;
      if (ours(b) && controls.indexOf(b) < controls.indexOf(a)) return;
      const s = b.getBoundingClientRect();
      const dx = Math.max(s.left - r.right, r.left - s.right), dy = Math.max(s.top - r.bottom, r.top - s.bottom);
      if (dx < -1 && dy < -1) found.push('overlap: "' + name(a) + '" and "' + name(b) + '"');
      else if (Math.max(dx, dy) < GAP - 0.5) found.push('touching: "' + name(a) + '" and "' + name(b) + '" (' + Math.max(dx, dy).toFixed(1) + 'px)');
    });
    const sides = new Set(['top', 'right', 'bottom', 'left']);
    for (const box of full(a) ? [] : chain(a).slice(1)) {
      if (box === document.body || box === document.documentElement) break;
      const s = box.getBoundingClientRect();
      for (const side of [...sides]) {
        if (!line(box, side)) continue;
        sides.delete(side);
        const gap = side === 'top' ? r.top - s.top - 1 : side === 'left' ? r.left - s.left - 1 : side === 'right' ? s.right - 1 - r.right : s.bottom - 1 - r.bottom;
        // a part of one control, drawn inside its border
        if (gap < GAP - 0.5 && !(set(a) && chain(set(a)!).includes(box))) found.push('edge: "' + name(a) + '" is ' + gap.toFixed(1) + 'px from the ' + side + ' of ' + (box.getAttribute('class') || box.localName).slice(0, 50));
      }
    }
    if (!saved && (r.right > document.documentElement.clientWidth + 1 || r.left < -1) && !chain(a).some((n) => /auto|scroll/.test(getComputedStyle(n).overflowX))) found.push('off the page: "' + name(a) + '"');
  });

  // one Copy prompt: with its icon and its dropdown. In a header or a bar it is the icon and the dropdown alone, elsewhere written out
  controls.filter((n) => ours(n) && /^(copy prompt|copied prompt)/i.test(name(n)) && !n.matches('[role^="menuitem"]')).forEach((n) => {
    const words = (n.textContent || '').trim();
    const row = chain(n).some((a) => a.matches('.pr-toolbar, [class*="stickyHeader__"], .prr-page-actions'));
    if (!(row ? /^(Copying…|Copied)?$/ : /^(Copy prompt|Copying…|Copied)$/).test(words) || !n.querySelector('svg') || !n.getAttribute('aria-haspopup')) found.push('another Copy prompt: "' + name(n) + '" reads "' + words + '"');
  });

  // a line across a thread spans it, and no two lie on each other
  all.filter((n) => n.matches('.gh-thread, review-thread-collapsible, [data-testid="review-thread"], .review-thread-component') && seen(n)).forEach((card) => {
    const wide = card.clientWidth;
    const lines: number[] = [];
    all.filter((n) => n !== card && chain(n).includes(card) && seen(n) && !n.matches(CONTROL + ', span, code, pre, img, .prr-count')).forEach((n) => {
      const top = line(n, 'top'), bottom = line(n, 'bottom');
      // tab underlines are a part of the tabs
      if ((!top && !bottom) || (line(n, 'left') && line(n, 'right')) || n.matches('[role="tablist"], [role="tab"], .prr-tabs') || chain(n).some((a) => a.matches('[role="menu"]'))) return;
      const r = n.getBoundingClientRect();
      // the line under a box's own head (the convention box) spans that box, not the thread
      if (chain(n).slice(1).some((a) => a !== card && chain(a).includes(card) && line(a, 'left') && line(a, 'right') && r.width >= a.clientWidth - 1)) return;
      if (r.width < wide - 2) found.push('partial line: ' + (n.getAttribute('class') || n.localName).slice(0, 50) + ' is ' + Math.round(r.width) + 'px of ' + wide);
      if (top) lines.push(r.top);
      if (bottom) lines.push(r.bottom - 1);
    });
    lines.sort((a, b) => a - b).forEach((y, i) => { if (i && y - lines[i - 1]! < 4) found.push('double line in a thread, ' + Math.round(y - card.getBoundingClientRect().top) + 'px down'); });
  });
  return [...new Set(found)];
}

module.exports = { faults };
