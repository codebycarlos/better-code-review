// Position checks for browser specs. Every argument called "part" is a Playwright locator that matches one drawn element.
// Locators see inside open shadow roots, so a spec loads the copy with open roots (harness.js, copyExtension).
'use strict';
import type { Locator, Page } from 'playwright';
type Parts = Record<string, Locator>;
type Box = { name: string; left: number; top: number; right: number; bottom: number };
const assert: typeof import('node:assert/strict') = require('node:assert/strict');

async function box(part: Locator, name: string) {
  const b = await part.boundingBox();
  assert.ok(b && b.width > 0 && b.height > 0, name + ' is drawn');
  return { name, left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height };
}
// parts: { name: locator, ... }, in the order given
const boxes = (parts: Parts) => Promise.all(Object.entries(parts).map(([name, part]) => box(part, name)));
const say = (b: Box) => b.name + ' [' + [b.left, b.top, b.right, b.bottom].map(Math.round).join(' ') + ']';
const SLACK = 0.5;                                          // half a pixel, for rounding

// each part sits wholly inside the card, at least min pixels from its left and right edges
async function inside(card: Locator, parts: Parts, min = 0) {
  const c = await box(card, 'the card');
  for (const b of await boxes(parts)) {
    assert.ok(b.left >= c.left + min - SLACK && b.right <= c.right - min + SLACK && b.top >= c.top - SLACK && b.bottom <= c.bottom + SLACK, say(b) + ' is not ' + min + 'px inside ' + say(c));
  }
}

// no two parts overlap, and between any two there are at least min pixels across or down
async function apart(parts: Parts, min: number) {
  const all = await boxes(parts);
  all.forEach((a, at) => all.slice(at + 1).forEach((b) => {
    const gap = Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
    assert.ok(gap >= min - SLACK, say(a) + ' and ' + say(b) + (gap < 0 ? ' overlap' : ' are ' + gap.toFixed(1) + 'px apart, not ' + min));
  }));
}

// the parts are on one line, left to right as given
async function inOrder(parts: Parts) {
  const all = await boxes(parts);
  all.slice(1).forEach((b, at) => {
    const a = all[at]!;
    assert.ok(a.right <= b.left + SLACK, say(a) + ' should be left of ' + say(b));
    assert.ok(a.top < b.bottom && b.top < a.bottom, say(a) + ' and ' + say(b) + ' are on different lines');
  });
}

// nothing else on the page is painted over the part: a line, a label, a sticky bar. Every pixel across three lines,
// because GitHub's timeline line is 2px wide and must not fall between two points.
async function notCrossed(part: Locator, name: string) {
  await part.scrollIntoViewIfNeeded();
  const over = await part.evaluate((n) => {
    const style = document.createElement('style');          // elementFromPoint skips what takes no pointer
    style.textContent = '*,*::before,*::after{pointer-events:auto!important}';
    document.head.append(style);
    const up = (x: Node): Node | null => x.parentNode || (x as ShadowRoot).host || null;
    const holds = (x: Node) => { for (let at: Node | null = x; at; at = up(at)) if (at === n) return true; return false; };
    const b = n.getBoundingClientRect(), found = new Set<string>();
    for (const y of [b.top + 3, (b.top + b.bottom) / 2, b.bottom - 3]) {
      for (let x = b.left + 1; x < b.right - 1; x += 1) {
        let hit = document.elementFromPoint(x, y);
        while (hit && hit.shadowRoot && hit.shadowRoot.elementFromPoint(x, y) && hit.shadowRoot.elementFromPoint(x, y) !== hit) hit = hit.shadowRoot.elementFromPoint(x, y);
        if (hit && !holds(hit)) found.add(hit.localName + (hit.id ? '#' + hit.id : '') + (typeof hit.className === 'string' && hit.className ? '.' + hit.className.split(' ')[0] : ''));
        if (!hit) found.add('the edge of the window');
      }
    }
    style.remove();
    return Array.from(found);
  });
  assert.deepEqual(over, [], name + ' is covered by ' + over.join(', '));
}

// the page does not scroll sideways at this width, and no named part is cut by the window's edge
async function fits(page: Page, width: number, parts: Parts = {}) {
  const before = page.viewportSize()!;
  await page.setViewportSize({ width, height: before.height });
  try {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(wide <= 0, 'the page scrolls ' + wide + 'px sideways at ' + width);
    for (const b of await boxes(parts)) assert.ok(b.left >= -SLACK && b.right <= width + SLACK, say(b) + ' is cut at ' + width + ' wide');
  } finally { await page.setViewportSize(before); }
}

// after the page has scrolled to y the part is still in the window
async function staysInView(page: Page, part: Locator, name: string, y: number) {
  await page.evaluate((to) => window.scrollTo(0, to), y);
  await page.waitForTimeout(200);
  const b = await box(part, name);
  const { height } = page.viewportSize()!;
  assert.ok(b.top >= 0 && b.bottom <= height, say(b) + ' is out of the window after scrolling to ' + y);
}

module.exports = { staysInView, inside, apart, inOrder, notCrossed, fits };
