// Sends email through a provider's web API (HTTPS), using Node's built-in fetch. No extra npm package is needed.
// This also works on free hosts that block normal email (SMTP) ports.
//
// .env settings:
//   EMAIL_PROVIDER = brevo | resend | console      (console = print the email in the server terminal; for local testing)
//   EMAIL_API_KEY  = the key from your provider
//   EMAIL_FROM     = the sender address you verified with the provider
//   EMAIL_FROM_NAME= optional display name
//   EMAIL_API_BASE = optional, only used by the automated tests

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Returns true if the email was handed to the provider, false if email is not configured. Throws if the provider refuses.
export async function sendMail({ to, subject, text, html }) {
  const provider = (process.env.EMAIL_PROVIDER || '').toLowerCase().trim();
  if (!provider) {
    console.warn('EMAIL_PROVIDER is not set, so the email to ' + to + ' was NOT sent.');
    return false;
  }
  if (provider === 'console') {
    console.log(`\n----- EMAIL (console mode) -----\nTo: ${to}\nSubject: ${subject}\n\n${text}\n--------------------------------\n`);
    return true;
  }

  if (provider !== 'brevo' && provider !== 'resend') throw new Error(`Unknown EMAIL_PROVIDER "${provider}" (use brevo, resend or console)`);
  const key = process.env.EMAIL_API_KEY;
  const from = process.env.EMAIL_FROM;
  const name = process.env.EMAIL_FROM_NAME || 'Eat Desi, Move Faster';
  if (!key || !from) throw new Error('EMAIL_API_KEY and EMAIL_FROM must be set for provider "' + provider + '"');
  const base = (process.env.EMAIL_API_BASE || '').replace(/\/$/, '');

  let url, headers, body;
  if (provider === 'brevo') {
    url = `${base || 'https://api.brevo.com'}/v3/smtp/email`;
    headers = { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' };
    body = { sender: { name, email: from }, to: [{ email: to }], subject, htmlContent: html, textContent: text };
  } else if (provider === 'resend') {
    url = `${base || 'https://api.resend.com'}/emails`;
    headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
    body = { from: `${name} <${from}>`, to: [to], subject, html, text };
  }

  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Email service error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return true;
}

// ---- the two emails we send ----
const page = (inner) => `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:auto;padding:24px;color:#0B1F3A">
<h2 style="margin:0 0 16px;font-size:22px">Eat Desi, Move Faster</h2>${inner}
<p style="margin-top:24px;font-size:12px;color:#5B6B80">General nutrition guidance only. This is an automated message from a college project.</p></div>`;

export function resetEmail({ name, link, minutes }) {
  const first = String(name || 'there').split(' ')[0];
  return {
    subject: 'Reset your password',
    text: `Hi ${first},\n\nWe got a request to reset your password. Open this link to choose a new one (it works for ${minutes} minutes and only once):\n\n${link}\n\nIf you did not ask for this, ignore this email. Your password stays the same.`,
    html: page(`<p>Hi ${escapeHtml(first)},</p><p>We got a request to reset your password. The link works for <b>${minutes} minutes</b> and only once.</p>
<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#FF8A1F;color:#0B1F3A;padding:14px 22px;border-radius:999px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
<p style="font-size:13px;color:#5B6B80">Button not working? Copy this address into your browser:<br>${escapeHtml(link)}</p>
<p>If you did not ask for this, ignore this email. Your password stays the same.</p>`),
  };
}

export function passwordChangedEmail({ name }) {
  const first = String(name || 'there').split(' ')[0];
  return {
    subject: 'Your password was changed',
    text: `Hi ${first},\n\nYour password was just changed. If this was you, nothing more to do.\nIf it was NOT you, reset your password again straight away.`,
    html: page(`<p>Hi ${escapeHtml(first)},</p><p>Your password was just changed. If this was you, nothing more to do.</p><p><b>If it was not you</b>, reset your password again straight away.</p>`),
  };
}
