import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { validateRegister, validateLogin, validateForgot, validateVerifyToken, validateReset } from '../middleware/validate.js';
import { createResetToken, hashToken, RESET_MINUTES, RESEND_SECONDS, INVALID_LINK } from '../utils/resetToken.js';
import { sendMail, resetEmail, passwordChangedEmail } from '../utils/mailer.js';

const router = Router();

function makeToken(user) {
  return jwt.sign({ id: String(user._id), role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

// POST /api/auth/register
router.post('/register', validateRegister, async (req, res) => {
  const { name, email, password, diet, allergies, kcal, theme } = req.body;

  const existing = await User.findOne({ email: email.toLowerCase().trim() });
  if (existing) return res.status(409).json({ error: 'An account with this email already exists' });

  const passwordHash = await bcrypt.hash(password, 10); // never store the plain password
  const user = await User.create({
    name: name.trim(),
    email,
    passwordHash,
    // optional preferences from the 3-step sign-up (the model has defaults for anything missing)
    ...(diet && { diet }),
    ...(allergies && { allergies }),
    ...(kcal && { kcal: Number(kcal) }),
    ...(theme && { theme }),
  });
  res.status(201).json({ token: makeToken(user), user });
});

// POST /api/auth/login
router.post('/login', validateLogin, async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.toLowerCase().trim() });
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) return res.status(401).json({ error: 'Wrong email or password' });

  res.json({ token: makeToken(user), user });
});

// ---------------- Forgot / reset password ----------------
// The website address used inside the email link. APP_URL is best; otherwise the first address of CLIENT_URL.
const appUrl = () => (process.env.APP_URL || (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0]).trim().replace(/\/$/, '');
// The SAME answer whether or not the email has an account, so nobody can use this form to find out who is registered
const SENT = `If an account exists for that email, we have sent a password reset link. It works for ${RESET_MINUTES} minutes.`;
const findByToken = (token) => User.findOne({ 'passwordReset.tokenHash': hashToken(token), 'passwordReset.expiresAt': { $gt: new Date() } });
const maskEmail = (e) => e.replace(/^(.).*(@.*)$/, '$1***$2');

// POST /api/auth/forgot-password  { email }
router.post('/forgot-password', validateForgot, async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase().trim() });
  if (user) {
    const last = user.passwordReset?.requestedAt;
    const tooSoon = last && Date.now() - new Date(last).getTime() < RESEND_SECONDS * 1000;
    if (!tooSoon) {
      const { token, tokenHash, expiresAt } = createResetToken();
      user.passwordReset = { tokenHash, expiresAt, requestedAt: new Date() }; // a new request replaces any older link
      await user.save();
      const link = `${appUrl()}/?reset=${token}`;
      // sent in the background: the reply takes the same time whether or not the account exists
      sendMail({ to: user.email, ...resetEmail({ name: user.name, link, minutes: RESET_MINUTES }) }).catch((err) => console.error('Reset email failed:', err.message));
    }
  }
  res.json({ ok: true, message: SENT });
});

// POST /api/auth/reset-password/verify  { token }  -> is this link still good? (the page checks before showing the form)
router.post('/reset-password/verify', validateVerifyToken, async (req, res) => {
  const user = await findByToken(req.body.token);
  if (!user) return res.status(400).json({ error: INVALID_LINK });
  res.json({ ok: true, email: maskEmail(user.email) });
});

// POST /api/auth/reset-password  { token, password }
router.post('/reset-password', validateReset, async (req, res) => {
  const user = await findByToken(req.body.token);
  if (!user) return res.status(400).json({ error: INVALID_LINK });
  user.passwordHash = await bcrypt.hash(req.body.password, 10);
  user.passwordReset = undefined; // the link works only once
  await user.save();
  sendMail({ to: user.email, ...passwordChangedEmail({ name: user.name }) }).catch((err) => console.error('Password-changed email failed:', err.message));
  res.json({ ok: true });
});

// GET /api/auth/me  -> the logged-in user
router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(401).json({ error: 'Account not found. Please log in again' });
  res.json(user);
});

export default router;
