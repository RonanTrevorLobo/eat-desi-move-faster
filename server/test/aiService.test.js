import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { askAI, buildSystemPrompt, buildInfoPrompt, parseIntent, classifyIntentWithAI } from '../src/utils/aiService.js';

// A tiny fake "AI company" server, so we can test our code without internet, a key, or cost.
function startFakeAI(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}
const stop = (server) => { server.close(); server.closeAllConnections(); };

const saved = { ...process.env };
afterEach(() => {
  process.env.AI_API_KEY = saved.AI_API_KEY ?? '';
  process.env.AI_BASE_URL = saved.AI_BASE_URL ?? '';
  process.env.AI_MODEL = saved.AI_MODEL ?? '';
});

test('askAI returns null when no key is set (the app then uses its fixed sentence)', async () => {
  delete process.env.AI_API_KEY;
  assert.equal(await askAI('system', [{ role: 'user', content: 'hi' }]), null);
});

test('askAI sends an OpenAI-style request and returns the text it receives', async () => {
  let seen;
  const server = await startFakeAI((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: '  Protein repairs muscle after training.  ' } }] }));
    });
  });
  process.env.AI_API_KEY = 'test-key';
  process.env.AI_BASE_URL = `http://127.0.0.1:${server.address().port}/v1beta/openai/`; // trailing slash on purpose
  process.env.AI_MODEL = 'test-model';

  const text = await askAI('SYSTEM PROMPT', [{ role: 'user', content: 'Why protein?' }]);
  stop(server);

  assert.equal(text, 'Protein repairs muscle after training.'); // trimmed
  assert.equal(seen.url, '/v1beta/openai/chat/completions'); // address built correctly
  assert.equal(seen.auth, 'Bearer test-key'); // key sent as a header, never in the URL
  assert.equal(seen.body.model, 'test-model');
  assert.equal(seen.body.messages[0].role, 'system');
  assert.equal(seen.body.messages[0].content, 'SYSTEM PROMPT');
  assert.equal(seen.body.messages[1].content, 'Why protein?');
});

test('askAI throws a readable error when the AI service refuses (wrong key, wrong model, limit reached)', async () => {
  const server = await startFakeAI((req, res) => {
    res.statusCode = 429;
    res.end('quota exceeded');
  });
  process.env.AI_API_KEY = 'test-key';
  process.env.AI_BASE_URL = `http://127.0.0.1:${server.address().port}/v1`;
  await assert.rejects(() => askAI('s', []), /AI service error 429/);
  stop(server);
});

test('buildSystemPrompt tells the model the diet, allergies, pantry and the recipes to talk about', () => {
  const user = { allergies: ['Peanuts'], targets: { calories: 2000, protein: 90, carbs: 250, fat: 60 } };
  const recipes = [{ name: 'Paneer kaathi roll', calories: 286, protein: 12, timeMinutes: 30, dietType: 'Vegetarian' }];
  const prompt = buildSystemPrompt(user, { diet: 'Vegetarian', kcal: 2000, maxTime: 45, pantry: ['onion', 'paneer'] }, recipes);
  assert.match(prompt, /Diet: Vegetarian/);
  assert.match(prompt, /Allergies: Peanuts/);
  assert.match(prompt, /onion, paneer/);
  assert.match(prompt, /Paneer kaathi roll/);
  assert.match(prompt, /never suggest meat to a vegetarian/);
});

test('askAI passes maxTokens and temperature when given (used by the tiny intent check)', async () => {
  let seen;
  const server = await startFakeAI((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen = JSON.parse(body);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: '{"intent":"info"}' } }] }));
    });
  });
  process.env.AI_API_KEY = 'k';
  process.env.AI_BASE_URL = `http://127.0.0.1:${server.address().port}/v1`;
  const intent = await classifyIntentWithAI('is a weekly plan good for weight loss?');
  stop(server);
  assert.equal(intent, 'info');
  assert.equal(seen.max_tokens, 16);
  assert.equal(seen.temperature, 0);
});

test('parseIntent reads the label and is safe with junk or no text', () => {
  assert.equal(parseIntent('{"intent":"recipes"}'), 'recipes');
  assert.equal(parseIntent('Sure! {"intent": "plan"} done'), 'plan');
  assert.equal(parseIntent('{"intent":"banana"}'), null);
  assert.equal(parseIntent('not json'), null);
  assert.equal(parseIntent(null), null);
});

test('classifyIntentWithAI returns null when there is no key', async () => {
  delete process.env.AI_API_KEY;
  assert.equal(await classifyIntentWithAI('anything'), null);
});

test('buildInfoPrompt asks for plain text and only mentions a card when there is one', () => {
  const user = { allergies: [] };
  const withCard = buildInfoPrompt(user, { diet: 'Vegetarian', kcal: 2000 }, { name: 'Palak paneer' });
  const noCard = buildInfoPrompt(user, { diet: 'Vegetarian', kcal: 2000 }, null);
  assert.match(withCard, /no markdown, no asterisks/);
  assert.match(withCard, /Palak paneer/);
  assert.match(noCard, /No recipe card is shown/);
});
