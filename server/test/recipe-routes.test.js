import test from 'node:test';
import assert from 'node:assert/strict';
import Recipe from '../src/models/Recipe.js';
import User from '../src/models/User.js';
import recipeRouter from '../src/routes/recipes.js';
import favouriteRouter from '../src/routes/favourites.js';

// Calls the real route functions with the database replaced by fakes.
const handler = (router, method, path) => router.stack.find((l) => l.route?.path === path && l.route.stack.some((s) => s.method === method)).route.stack.at(-1).handle;
const fakeRes = () => { const r = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } }; return r; };
const ID = '64f000000000000000000009';

test('deleting your own recipe also removes it from everyone\'s Saved lists', async () => {
  let deleted = false; let pulled = null;
  Recipe.findById = async () => ({ _id: ID, createdBy: 'u1', deleteOne: async () => { deleted = true; } });
  User.updateMany = async (filter, update) => { pulled = { filter, update }; return {}; };
  const res = fakeRes();
  await handler(recipeRouter, 'delete', '/:id')({ params: { id: ID }, user: { id: 'u1', role: 'user' } }, res);
  assert.deepEqual(res.body, { ok: true });
  assert.equal(deleted, true);
  assert.deepEqual(pulled.update, { $pull: { favourites: ID } });
});

test('you cannot delete somebody else\'s recipe (403), an admin can', async () => {
  let deleted = false;
  Recipe.findById = async () => ({ _id: ID, createdBy: 'someone-else', deleteOne: async () => { deleted = true; } });
  User.updateMany = async () => ({});
  const stranger = fakeRes();
  await handler(recipeRouter, 'delete', '/:id')({ params: { id: ID }, user: { id: 'u1', role: 'user' } }, stranger);
  assert.equal(stranger.code, 403);
  assert.equal(deleted, false);
  const admin = fakeRes();
  await handler(recipeRouter, 'delete', '/:id')({ params: { id: ID }, user: { id: 'boss', role: 'admin' } }, admin);
  assert.deepEqual(admin.body, { ok: true });
  assert.equal(deleted, true);
});

test('favourite ids skip recipes that no longer exist', async () => {
  User.findById = async () => ({ favourites: [ID, '64f00000000000000000dead'] });
  Recipe.find = () => ({ select: () => ({ lean: async () => [{ _id: ID }] }) });
  const res = fakeRes();
  await handler(favouriteRouter, 'get', '/ids')({ user: { id: 'u1' } }, res);
  assert.deepEqual(res.body, [ID]);
});
