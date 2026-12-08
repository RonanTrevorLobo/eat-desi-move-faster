import test, { afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { sendMail, resetEmail, passwordChangedEmail } from '../src/utils/mailer.js';
import { createResetToken, hashToken, RESET_MINUTES, TOKEN_FORMAT } from '../src/utils/resetToken.js';

// A tiny fake "email company" that records what it receives.
let received = [], status = 200;
const fake = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => { received.push({ url: req.url, headers: req.headers, body: JSON.parse(raw) }); res.statusCode = status; res.end(status === 200 ? '{"id":"1"}' : 'nope'); });
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
after(() => { fake.close(); fake.closeAllConnections(); });
const saved = { ...process.env };
afterEach(() => { received = []; status = 200; for (const k of ['EMAIL_PROVIDER', 'EMAIL_API_KEY', 'EMAIL_FROM', 'EMAIL_FROM_NAME', 'EMAIL_API_BASE']) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });
const use = (provider) => Object.assign(process.env, { EMAIL_PROVIDER: provider, EMAIL_API_KEY: 'secret-key', EMAIL_FROM: 'sender@example.com', EMAIL_FROM_NAME: 'Eat Desi', EMAIL_API_BASE: `http://127.0.0.1:${fake.address().port}` });
const mail = { to: 'asha@example.com', subject: 'Hi', text: 'plain', html: '<p>html</p>' };

test('no provider configured: nothing is sent and nothing crashes', async () => {
  delete process.env.EMAIL_PROVIDER;
  assert.equal(await sendMail(mail), false);
  assert.equal(received.length, 0);
});

test('brevo: sends the request in Brevo\'s format', async () => {
  use('brevo');
  assert.equal(await sendMail(mail), true);
  const r = received[0];
  assert.equal(r.url, '/v3/smtp/email');
  assert.equal(r.headers['api-key'], 'secret-key');
  assert.deepEqual(r.body.sender, { name: 'Eat Desi', email: 'sender@example.com' });
  assert.deepEqual(r.body.to, [{ email: 'asha@example.com' }]);
  assert.equal(r.body.subject, 'Hi');
  assert.equal(r.body.htmlContent, '<p>html</p>');
  assert.equal(r.body.textContent, 'plain');
});

test('resend: sends the request in Resend\'s format', async () => {
  use('resend');
  assert.equal(await sendMail(mail), true);
  const r = received[0];
  assert.equal(r.url, '/emails');
  assert.equal(r.headers.authorization, 'Bearer secret-key');
  assert.equal(r.body.from, 'Eat Desi <sender@example.com>');
  assert.deepEqual(r.body.to, ['asha@example.com']);
  assert.equal(r.body.html, '<p>html</p>');
});

test('a refusal from the email company becomes a readable error', async () => {
  use('brevo'); status = 401;
  await assert.rejects(() => sendMail(mail), /Email service error 401/);
});

test('missing key / unknown provider are clear errors', async () => {
  process.env.EMAIL_PROVIDER = 'brevo'; delete process.env.EMAIL_API_KEY;
  await assert.rejects(() => sendMail(mail), /EMAIL_API_KEY and EMAIL_FROM/);
  process.env.EMAIL_PROVIDER = 'pigeon';
  await assert.rejects(() => sendMail(mail), /Unknown EMAIL_PROVIDER/);
});

test('console mode "sends" by printing (for local testing)', async () => {
  process.env.EMAIL_PROVIDER = 'console';
  const log = console.log; let printed = ''; console.log = (...a) => { printed += a.join(' '); };
  try { assert.equal(await sendMail(mail), true); } finally { console.log = log; }
  assert.match(printed, /asha@example.com/);
  assert.match(printed, /plain/);
});

test('reset email contains the link, the minutes, and cannot be tricked by a hostile name', () => {
  const m = resetEmail({ name: '<script>alert(1)</script> Rao', link: 'https://site.app/?reset=abc', minutes: 30 });
  assert.match(m.text, /https:\/\/site\.app\/\?reset=abc/);
  assert.match(m.text, /30 minutes/);
  assert.ok(!m.html.includes('<script>'));
  assert.match(m.html, /href="https:\/\/site\.app\/\?reset=abc"/);
  assert.match(passwordChangedEmail({ name: 'Asha Rao' }).text, /Hi Asha/);
});

test('reset tokens: 64 hex characters, unique, only the hash is meant to be stored, expiry about 30 minutes', () => {
  const a = createResetToken(), b = createResetToken();
  assert.match(a.token, TOKEN_FORMAT);
  assert.notEqual(a.token, b.token);
  assert.equal(a.tokenHash, hashToken(a.token));
  assert.notEqual(a.tokenHash, a.token);
  const minutes = (a.expiresAt - Date.now()) / 60000;
  assert.ok(Math.abs(minutes - RESET_MINUTES) < 0.1, `expiry was ${minutes} minutes`);
});
