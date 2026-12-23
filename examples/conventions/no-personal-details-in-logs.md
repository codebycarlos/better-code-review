# Do not log personal details

Logs hold ids, not names, email addresses or street addresses.

Why: many people can read logs.

Right:

```ts
log.info('order placed', { orderId })
```

Wrong:

```ts
log.info('order placed', { email })
```

Does not apply to: made-up details in tests.
