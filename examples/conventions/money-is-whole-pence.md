# Money is whole pence

Prices and totals are whole numbers of pence. Turn them into pounds only to show them.

Why: sums of decimal pounds can be wrong by a penny.

Right:

```ts
const totalInPence = 199 + 350
```

Wrong:

```ts
const total = 1.99 + 3.5
```

Does not apply to: text that only shows a price.
