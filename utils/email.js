const nodemailer = require('nodemailer');

function buildTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) return null;
  // Treat placeholder/example values as "not configured" so development falls
  // back to logging the reset link instead of failing to send.
  if (/example|localhost|your-smtp|change-me/i.test(host + user + pass)) return null;

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    tls: { rejectUnauthorized: false },
    auth: { user, pass }
  });
}

const fromAddress = process.env.SMTP_FROM || 'noreply@example.com';
const fromName = process.env.SMTP_FROM_NAME || 'SECI Vendor Management Portal';

async function sendResetEmail({ to, resetLink, expiresInMinutes }) {
  const transporter = buildTransporter();
  const html = `
    <div style="font-family: Inter, Arial, sans-serif; line-height: 1.6; color: #1E293B;">
      <h2 style="color: #4B2CCB;">Password Reset Request</h2>
      <p>You requested a password reset for your SECI Vendor Management Portal account.</p>
      <p>Click the button below to reset your password. This link will expire in ${expiresInMinutes} minutes.</p>
      <p style="margin: 24px 0;">
        <a href="${resetLink}" style="background: #4B2CCB; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: 600;">Reset Password</a>
      </p>
      <p>Or copy and paste this link into your browser:<br>${resetLink}</p>
      <p>If you did not request this reset, you can safely ignore this email.</p>
      <hr style="border: none; border-top: 1px solid #E2E8F0; margin: 24px 0;">
      <p style="font-size: 12px; color: #64748B;">SECI Vendor Management Portal &mdash; Solar Energy Corporation of India Limited</p>
    </div>
  `;
  const text = `Password Reset Request\n\nYou requested a password reset for your SECI Vendor Management Portal account.\n\nReset link: ${resetLink}\nThis link will expire in ${expiresInMinutes} minutes.\n\nIf you did not request this reset, you can safely ignore this email.\n\nSECI Vendor Management Portal`;

  if (transporter) {
    await transporter.sendMail({
      from: `"${fromName}" <${fromAddress}>`,
      to,
      subject: 'SECI Vendor Management Portal - Password Reset',
      text,
      html
    });
  } else {
    // Development fallback: SMTP not configured, log the reset link instead of sending.
    console.log(`[DEV] Password reset email to ${to}:`);
    console.log(`[DEV] Reset link: ${resetLink}`);
    console.log(`[DEV] Expires in: ${expiresInMinutes} minutes`);
  }
}

module.exports = { sendResetEmail };
