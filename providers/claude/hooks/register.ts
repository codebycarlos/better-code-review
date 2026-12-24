import type { Register } from 'claude-code'

// After an update, gives Chrome the new copy of the helper. It does nothing before setup.
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.process.run(['python3', `${$.plugin.root}/scripts/setup.py`, '--refresh'])
    return next(e)
  })
}
