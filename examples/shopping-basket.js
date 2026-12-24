export function basketTotal(items) {
  let total = 0;
  for (const item of items) {
    total += item.price * item.quantity;
  }
  return total;
}

export function addItem(items, item) {
  items.push(item);
  return items;
}
