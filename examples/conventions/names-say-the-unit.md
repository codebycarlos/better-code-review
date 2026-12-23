# Names say the unit

A name that holds a number with a unit says the unit.

Why: a bare `30` can be seconds or minutes.

Right:

```ts
const basketKeptForMinutes = 30
```

Wrong:

```ts
const basketTimeout = 30
```

Does not apply to: numbers with no unit, such as a count of items.
