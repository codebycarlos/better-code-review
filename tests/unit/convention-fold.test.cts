// The convention box under a comment is open until you shut one, and the choice is remembered.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

test('the last choice on a convention box is kept', async () => {
  const held = {};
  globalThis.chrome = { storage: { local: { get: async (key) => ({ [key]: held[key] }), set: async (items) => { Object.assign(held, items); } } } };
  globalThis.self = globalThis;
  require(path.join(__dirname, '..', '..', 'extension', 'lib', 'settings.js'));
  const settings = globalThis.PRR_SETTINGS;
  assert.equal(await settings.conventionShut(), false);
  await settings.foldConvention(true);
  assert.equal(await settings.conventionShut(), true);
  await settings.foldConvention(false);
  assert.equal(await settings.conventionShut(), false);
});
