# Every bug fix has a test

A bug fix comes with a test that fails without it.

Why: the same bug should not come back.

Right:

```ts
test('an empty basket has a total of 0', () => {
  expect(total([])).toBe(0)
})
```

Wrong:

```ts
// fixed the empty basket, no test added
```

Does not apply to: changes to words or styling only.
