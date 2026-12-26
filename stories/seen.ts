// Waits for the product to draw, then finds an element inside its shadow roots.
function find(root: ParentNode, selector: string): Element | null {
  const hit = root.querySelector(selector);
  if (hit) return hit;
  for (const node of root.querySelectorAll('*')) {
    const inside = node.shadowRoot && find(node.shadowRoot, selector);
    if (inside) return inside;
  }
  return null;
}
export async function seen(root: ParentNode, selector: string): Promise<Element> {
  for (let tries = 0; tries < 200; tries++) {
    const drawn = !root.querySelector('.gh-comment, [data-story-top]') || root.querySelector('[data-story-drawn]');
    const hit = drawn && find(root, selector);
    if (hit) return hit;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error('nothing drawn matches ' + selector);
}
