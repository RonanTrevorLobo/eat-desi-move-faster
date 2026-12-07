import test, { after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import Recipe from '../src/models/Recipe.js';
import User from '../src/models/User.js';
import Chat from '../src/models/Chat.js';
import chatRouter from '../src/routes/chat.js';

// These tests call the REAL route function for POST /api/chat. No database and no real AI are needed:
// the database calls are replaced by small fakes, and the "AI company" is a tiny local server.
// They exist because a missing helper in chat.js once crashed every health question with a 500 error.

const post = chatRouter.stack.find((l) => l.route?.path === '/' && l.route.stack.some((s) => s.method === 'post')).route.stack.at(-1).handle;

const dish = (n, name, extra) => ({ _id: `64f00000000000000000000${n}`, name, dietType: 'Vegetarian', category: 'Main', calories: 300, protein: 14, timeMinutes: 30, zone: 'North Indian', ingredients: [{ name: 'Paneer' }], ...extra });
const DISHES = [dish(1, 'Palak paneer'), dish(2, 'Paneer tikka', { category: 'Snack' }), dish(3, 'Moong dal chilla', { category: 'Breakfast', ingredients: [{ name: 'Moong dal' }] })];
// pretend database: find() returns everything whose name matches the "name" regex in the query (like the real one does)
Recipe.find = (query = {}) => {
  const rows = DISHES.filter((r) => !query.name || query.name.test(r.name));
  const chain = { sort: () => chain, limit: () => chain, select: () => chain, lean: async () => rows, then: (ok) => ok(rows) };
  return chain;
};
User.findById = async () => ({ _id: 'u1', diet: 'Vegetarian', kcal: 2000, allergies: [], targets: {} });
Chat.findOne = async () => ({ messages: [], save: async () => {} });

// the fake AI company: the tiny "which intent?" question gets JSON, everything else gets one sentence
const fakeAI = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const body = JSON.parse(raw);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: body.max_tokens === 16 ? '{"intent":"info"}' : 'Protein repairs muscle after training.' } }] }));
  });
});
await new Promise((resolve) => fakeAI.listen(0, '127.0.0.1', resolve));
after(() => { fakeAI.close(); fakeAI.closeAllConnections(); });
afterEach(() => { delete process.env.AI_API_KEY; });
const aiOn = () => { process.env.AI_API_KEY = 'test'; process.env.AI_BASE_URL = `http://127.0.0.1:${fakeAI.address().port}/v1`; };

async function ask(message) {
  let out;
  const res = { status(code) { this.code = code; return this; }, json(body) { out = { code: this.code ?? 200, ...body }; return this; } };
  await post({ user: { id: 'u1' }, body: { message, pantry: [], diet: 'Vegetarian', maxTime: 45, kcal: 2000 } }, res);
  return out;
}

test('a health question gets a text answer from the AI and no recipe cards', async () => {
  aiOn();
  const r = await ask('why is protein important after a workout');
  assert.equal(r.code, 200);
  assert.equal(r.mode, 'info');
  assert.equal(r.kind, 'text');
  assert.equal(r.aiUsed, true);
  assert.match(r.reply, /Protein repairs muscle/);
  assert.equal(r.recipes, undefined);
});

test('a health question that names a dish gets the answer plus exactly one matching card', async () => {
  aiOn();
  const r = await ask('Is paneer good for weight loss?');
  assert.equal(r.mode, 'info');
  assert.equal(r.kind, 'recipes');
  assert.equal(r.recipes.length, 1);
  assert.match(r.recipes[0].name, /paneer/i);
});

test('without an AI key a health question still answers (no crash) and says why', async () => {
  const r = await ask('is it good to eat 3 meals a day');
  assert.equal(r.code, 200);
  assert.equal(r.mode, 'info');
  assert.equal(r.aiUsed, false);
  assert.match(r.reply, /AI model is switched on/);
});

test('a recipe request keeps returning recipe cards with the AI sentence', async () => {
  aiOn();
  const r = await ask('high protein dinner');
  assert.equal(r.mode, 'recipes');
  assert.equal(r.kind, 'recipes');
  assert.ok(r.recipes.length >= 1);
  assert.equal(r.aiUsed, true);
});

test('a recipe request without an AI key uses the fixed sentence and still shows cards', async () => {
  const r = await ask('high protein dinner');
  assert.equal(r.mode, 'recipes');
  assert.ok(r.recipes.length >= 1);
  assert.equal(r.aiUsed, false);
});

test('"weekly meal plan" builds a plan, but "plant based dinner" does not', async () => {
  assert.equal((await ask('weekly meal plan')).mode, 'plan');
  assert.equal((await ask('plant based dinner')).mode, 'recipes');
});

test('an unclear message is labelled by the AI (info), or treated as a recipe request when there is no key', async () => {
  aiOn();
  assert.equal((await ask('Should I skip dinner')).mode, 'info');
  delete process.env.AI_API_KEY;
  assert.equal((await ask('Should I skip dinner')).mode, 'recipes');
});

test('an empty message is rejected with a clear error', async () => {
  const r = await ask('   ');
  assert.equal(r.code, 400);
  assert.match(r.errors[0], /Type a message/);
});
