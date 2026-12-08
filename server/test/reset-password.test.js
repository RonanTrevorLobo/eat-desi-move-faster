import test, { after, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import User from '../src/models/User.js';
import authRouter from '../src/routes/auth.js';
import { hashToken } from '../src/utils/resetToken.js';

// Walks through the whole "forgot password" flow by calling the REAL route functions.
// The database is a small in-memory fake and the email company is a tiny local server, so no internet or key is needed.

process.env.JWT_SECRET = 'test-secret';
const call = async (method, path, body) => {
  const layer = authRouter.stack.find((l) => l.route?.path === path && l.route.stack.some((s) => s.method === method));
  let out;
  const res = { status(c) { this.code = c; return this; }, json(b) { out = { code: this.code ?? 200, ...b }; return this; } };
  for (const { handle } of layer.route.stack) { // run the validators, then the real handler, like Express does
    let moved = false;
    await handle({ body }, res, () => { moved = true; });
    if (!moved) break;
  }
  return out;
};

// ---- fake database: a list of users + the only two ways the routes look a user up ----
let users;
const makeUser = async () => ({ _id: 'u1', name: 'Asha Rao', email: 'asha@example.com', role: 'user', passwordHash: await bcrypt.hash('OldPass123', 4), save: async function () { return this; } });
User.findOne = async (q) => {
  if (q.email) return users.find((u) => u.email === q.email) || null;
  const hash = q['passwordReset.tokenHash'], after = q['passwordReset.expiresAt'].$gt;
  return users.find((u) => u.passwordReset?.tokenHash === hash && u.passwordReset.expiresAt > after) || null;
};

// ---- fake email company ----
let mails = [], waiting = [];
const provider = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => { const m = JSON.parse(raw); mails.push(m); waiting.shift()?.(m); res.setHeader('Content-Type', 'application/json'); res.end('{"messageId":"1"}'); });
});
await new Promise((r) => provider.listen(0, '127.0.0.1', r));
after(() => { provider.close(); provider.closeAllConnections(); });
const nextMail = () => new Promise((resolve) => waiting.push(resolve));
const saved = { ...process.env };
beforeEach(async () => {
  users = [await makeUser()]; mails = []; waiting = [];
  Object.assign(process.env, { EMAIL_PROVIDER: 'brevo', EMAIL_API_KEY: 'k', EMAIL_FROM: 'sender@example.com', EMAIL_API_BASE: `http://127.0.0.1:${provider.address().port}`, APP_URL: 'https://site.example/' });
});
afterEach(() => { for (const k of ['EMAIL_PROVIDER', 'EMAIL_API_KEY', 'EMAIL_FROM', 'EMAIL_API_BASE', 'APP_URL']) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

// asks for a reset email and returns the token that was inside the emailed link
async function requestLink() {
  const mail = nextMail();
  const r = await call('post', '/forgot-password', { email: 'Asha@Example.com' }); // capitals on purpose
  const m = await mail;
  const token = m.textContent.match(/\?reset=([a-f0-9]{64})/)[1];
  return { r, m, token };
}

test('forgot password: emails a link, and the database keeps only the HASH of the token', async () => {
  const { r, m, token } = await requestLink();
  assert.equal(r.code, 200);
  assert.equal(m.to[0].email, 'asha@example.com');
  assert.match(m.textContent, /^Hi Asha,/);
  assert.ok(m.textContent.includes('https://site.example/?reset=' + token), 'link uses APP_URL without a double slash');
  const stored = users[0].passwordReset;
  assert.equal(stored.tokenHash, hashToken(token));
  assert.notEqual(stored.tokenHash, token);
  assert.ok(JSON.stringify(stored).indexOf(token) === -1, 'the real token is not stored anywhere');
  const minutes = (stored.expiresAt - Date.now()) / 60000;
  assert.ok(minutes > 29 && minutes <= 30, `expires in ${minutes} minutes`);
});

test('an unknown email gets the SAME answer and no email is sent (nobody can find out who has an account)', async () => {
  const known = await call('post', '/forgot-password', { email: 'asha@example.com' });
  await nextMail();
  const unknown = await call('post', '/forgot-password', { email: 'nobody@example.com' });
  await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual(unknown, known);
  assert.equal(mails.length, 1);
});

test('a malformed email is rejected with a clear message', async () => {
  const r = await call('post', '/forgot-password', { email: 'not-an-email' });
  assert.equal(r.code, 400);
  assert.match(r.errors[0], /valid email/);
});

test('asking twice within a minute sends only one email (stops email spam)', async () => {
  await requestLink();
  const first = users[0].passwordReset.tokenHash;
  await call('post', '/forgot-password', { email: 'asha@example.com' });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(mails.length, 1);
  assert.equal(users[0].passwordReset.tokenHash, first);
});

test('verify: a fresh link is accepted (and the email is masked); garbage and expired links are refused', async () => {
  const { token } = await requestLink();
  const ok = await call('post', '/reset-password/verify', { token });
  assert.equal(ok.code, 200);
  assert.equal(ok.email, 'a***@example.com');
  assert.equal((await call('post', '/reset-password/verify', { token: 'abc' })).code, 400);
  assert.equal((await call('post', '/reset-password/verify', { token: 'f'.repeat(64) })).code, 400);
  users[0].passwordReset.expiresAt = new Date(Date.now() - 1000);
  const late = await call('post', '/reset-password/verify', { token });
  assert.equal(late.code, 400);
  assert.match(late.error, /invalid or has expired/);
});

test('reset: a weak password is refused and the link still works afterwards', async () => {
  const { token } = await requestLink();
  const weak = await call('post', '/reset-password', { token, password: 'short' });
  assert.equal(weak.code, 400);
  assert.match(weak.errors[0], /8\+ characters and a number/);
  assert.equal((await call('post', '/reset-password/verify', { token })).code, 200);
});

test('reset: the new password works, the old one stops, the link cannot be reused, a confirmation email is sent', async () => {
  const { token } = await requestLink();
  const changed = nextMail();
  const done = await call('post', '/reset-password', { token, password: 'NewPass456' });
  assert.equal(done.code, 200);
  assert.equal(users[0].passwordReset, undefined);
  assert.equal(await bcrypt.compare('NewPass456', users[0].passwordHash), true);
  assert.equal(await bcrypt.compare('OldPass123', users[0].passwordHash), false);
  assert.match((await changed).subject, /password was changed/);

  const again = await call('post', '/reset-password', { token, password: 'Another789' });
  assert.equal(again.code, 400);
  assert.equal(await bcrypt.compare('NewPass456', users[0].passwordHash), true);

  assert.equal((await call('post', '/login', { email: 'asha@example.com', password: 'NewPass456' })).code, 200);
  assert.equal((await call('post', '/login', { email: 'asha@example.com', password: 'OldPass123' })).code, 401);
});

test('reset: an expired link cannot change the password', async () => {
  const { token } = await requestLink();
  users[0].passwordReset.expiresAt = new Date(Date.now() - 60_000);
  const r = await call('post', '/reset-password', { token, password: 'NewPass456' });
  assert.equal(r.code, 400);
  assert.equal(await bcrypt.compare('OldPass123', users[0].passwordHash), true);
});

test('if the email company is down the user still gets the normal answer (the problem is only logged)', async () => {
  process.env.EMAIL_API_BASE = 'http://127.0.0.1:1'; // nothing listens here
  const err = console.error; let logged = ''; console.error = (...a) => { logged += a.join(' '); };
  try {
    const r = await call('post', '/forgot-password', { email: 'asha@example.com' });
    assert.equal(r.code, 200);
    await new Promise((res) => setTimeout(res, 300));
  } finally { console.error = err; }
  assert.match(logged, /Reset email failed/);
});
