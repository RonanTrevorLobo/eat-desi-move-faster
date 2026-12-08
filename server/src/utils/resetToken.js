// Password-reset tokens. The token that goes into the email is random and secret.
// The DATABASE only keeps its SHA-256 hash, so a leaked database cannot be used to reset anyone's password.
import crypto from 'node:crypto';

export const RESET_MINUTES = 30; // how long a reset link works
export const RESEND_SECONDS = 60; // at most one reset email per account per minute (stops email spam)
export const TOKEN_FORMAT = /^[a-f0-9]{64}$/;
export const INVALID_LINK = 'This reset link is invalid or has expired. Please request a new one.';

export const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

export function createResetToken() {
  const token = crypto.randomBytes(32).toString('hex'); // 64 characters, impossible to guess
  return { token, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) };
}
