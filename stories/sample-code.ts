// The invented file the story diffs show, src/cart/total.ts. Long enough that no story repeats a line, and coloured with
// GitHub's own syntax tokens, so it follows the theme.
const SOURCE = `import type { Basket, Line, Product } from './types';

export function total(cart: Basket, ids: string[]): number {
  let sum = 0;
  for (const id of ids) {
    const item = cart.find((line) => line.id === id);
    sum += item.price * item.count;
  }
  return sum;
}

// Money is kept in pence, so that adding never drifts.
export const format = (pence: number, currency = 'GBP'): string =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(pence / 100);

export interface Discount {
  code: string;
  percent: number;
  minimum?: number;
  expires?: Date;
}

export function applies(discount: Discount, subtotal: number, now: Date): boolean {
  if (discount.expires && discount.expires < now) return false;
  if (discount.minimum && subtotal < discount.minimum) return false;
  return discount.percent > 0 && discount.percent <= 100;
}

export function bestDiscount(all: Discount[], subtotal: number, now = new Date()) {
  const usable = all.filter((discount) => applies(discount, subtotal, now));
  usable.sort((a, b) => b.percent - a.percent);
  return usable[0] ?? null;
}

export function discounted(subtotal: number, discount: Discount | null): number {
  if (!discount) return subtotal;
  const off = Math.round((subtotal * discount.percent) / 100);
  return Math.max(0, subtotal - off);
}

const FREE_DELIVERY_FROM = 5000;
const DELIVERY = { standard: 395, express: 895 } as const;

export function delivery(subtotal: number, speed: keyof typeof DELIVERY): number {
  if (speed === 'standard' && subtotal >= FREE_DELIVERY_FROM) return 0;
  return DELIVERY[speed];
}

export function merge(first: Line[], second: Line[]): Line[] {
  const byId = new Map<string, Line>();
  for (const line of [...first, ...second]) {
    const seen = byId.get(line.id);
    if (seen) {
      byId.set(line.id, { ...seen, count: seen.count + line.count });
    } else {
      byId.set(line.id, { ...line });
    }
  }
  return Array.from(byId.values());
}

export function setCount(lines: Line[], id: string, count: number): Line[] {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a whole number');
  }
  if (count === 0) return lines.filter((line) => line.id !== id);
  return lines.map((line) => (line.id === id ? { ...line, count } : line));
}

export function add(lines: Line[], product: Product, count = 1): Line[] {
  const held = lines.find((line) => line.id === product.id);
  if (held) return setCount(lines, product.id, held.count + count);
  const next = { id: product.id, name: product.name, price: product.price, count };
  return [...lines, next];
}

// VAT is already in the price. This is the part of it that is tax.
export function vatIncluded(pence: number, rate = 0.2): number {
  return Math.round(pence - pence / (1 + rate));
}

export interface Summary {
  items: number;
  subtotal: number;
  saved: number;
  delivery: number;
  total: number;
  vat: number;
}

export function summarise(lines: Line[], codes: Discount[], speed: keyof typeof DELIVERY): Summary {
  const items = lines.reduce((count, line) => count + line.count, 0);
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.count, 0);
  const after = discounted(subtotal, bestDiscount(codes, subtotal));
  const carriage = items ? delivery(after, speed) : 0;
  return {
    items,
    subtotal,
    saved: subtotal - after,
    delivery: carriage,
    total: after + carriage,
    vat: vatIncluded(after + carriage),
  };
}

export function receipt(summary: Summary): string[] {
  const rows = [
    \`Items: \${summary.items}\`,
    \`Subtotal: \${format(summary.subtotal)}\`,
  ];
  if (summary.saved > 0) rows.push(\`You saved \${format(summary.saved)}\`);
  rows.push(summary.delivery ? \`Delivery: \${format(summary.delivery)}\` : 'Free delivery');
  rows.push(\`Total: \${format(summary.total)}\`);
  rows.push(\`Including VAT of \${format(summary.vat)}\`);
  return rows;
}

export function isEmpty(lines: Line[]): boolean {
  return lines.every((line) => line.count === 0);
}

export function remove(lines: Line[], id: string): Line[] {
  return lines.filter((line) => line.id !== id);
}

export function cheapest(lines: Line[]): Line | null {
  return lines.reduce<Line | null>((least, line) => {
    if (!least || line.price < least.price) return line;
    return least;
  }, null);
}`.split('\n');

const TOKEN = /(\/\/.*$)|('[^']*'|`[^`]*`)|\b(import|from|export|function|const|let|for|of|if|else|return|throw|new|interface|type|as|typeof|keyof)\b|\b(\d+(?:\.\d+)?|null|true|false)\b|\b([A-Za-z_]\w*)(?=\()/g;
const KINDS = ['comment', 'string', 'keyword', 'constant', 'entity'];

// line n of the file, counted from 1, as the nodes of one cell
export function code(n: number): (Node | string)[] {
  const text = SOURCE[(n - 1) % SOURCE.length]!, out: (Node | string)[] = [];
  let at = 0;
  for (const match of text.matchAll(TOKEN)) {
    const span = document.createElement('span');
    span.style.color = 'var(--prettylights-syntax-' + KINDS[match.slice(1).findIndex((group) => group !== undefined)] + ')';
    span.textContent = match[0];
    out.push(text.slice(at, match.index), span);
    at = match.index! + match[0].length;
  }
  out.push(text.slice(at));
  return out;
}
