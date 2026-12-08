const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const { JWT_SECRET, verify_token, accessLevelOf, isSeciRole, canEditFiles, canCreateProject } = require('../middleware/auth');
const { sendResetEmail } = require('../utils/email');
const router = express.Router();

function publicUser(user) {
  const accessLevel = accessLevelOf(user);
  return {
    id: user.id,
    uuid: user.uuid,
    name: user.name,
    email: user.email,
    role: user.role,
    accessLevel,
    isSeci: isSeciRole(user),
    isVendor: user.role === 'vendor',
    canEditFiles: canEditFiles(user),
    canCreateProject: canCreateProject(user),
    showAdminPanel: user.role === 'admin' || user.accessLevel === 'head'
  };
}

router.post('/signup', async (req, res) => {
  try {
    const { name, email, password, uuid } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Name, email, and password required' });

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ where: { email: normalizedEmail } });
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({
      uuid: uuid || undefined,
      name: name.trim(),
      email: normalizedEmail,
      password: hashed,
      role: 'admin',
      accessLevel: 'head'
    });
    res.status(201).json({ message: 'Admin account created', user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ where: { email: normalizedEmail } });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ error: 'Invalid credentials' });

    if (!user.isActive) return res.status(401).json({ error: 'Account is inactive' });

    const token = jwt.sign({ id: user.id, role: user.role, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '8h' });
    res.json({ token, user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/me', verify_token, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// Rate limit forgot-password per IP to prevent abuse / email enumeration
const forgotPasswordLimiter = rateLimit({
  windowMs: 200 * 60 * 1000,
  max: 5,
  message: { error: 'Too many reset requests. Please try again later.' },
  keyGenerator: (req) => req.ip
});

router.post('/forgot-password', forgotPasswordLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ where: { email: normalizedEmail } });

    const ttlMinutes = Number(process.env.RESET_TOKEN_TTL_MINUTES) || 60;
    const baseUrl = (process.env.RESET_LINK_BASE || 'http://localhost:3001').replace(/\/$/, '');

    // Always return the same generic message regardless of whether the email exists.
    const successMessage = 'If an account exists, a reset link has been sent.';

    if (!user || !user.isActive) {
      return res.json({ message: successMessage });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + ttlMinutes * 60 * 1000);

    await user.update({ reset_token: token, reset_token_expires: expires });

    const resetLink = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}&email=${encodeURIComponent(user.email)}`;

    try {
      await sendResetEmail({
        to: user.email,
        resetLink,
        expiresInMinutes: ttlMinutes
      });
    } catch (mailErr) {
      console.error('Failed to send reset email:', mailErr.message);
      // Dev fallback: log the reset link so the flow can be tested without working SMTP.
      if (process.env.NODE_ENV === 'development') {
        console.log(`[DEV] Reset link for ${user.email}: ${resetLink}`);
      } else {
        // In production, do not leak email existence; clear stale token.
        await user.update({ reset_token: null, reset_token_expires: null });
        return res.status(500).json({ error: 'Unable to send reset email. Please try again later.' });
      }
    }

    return res.json({ message: successMessage });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const { email, token, new_password } = req.body;
    if (!email || !token || !new_password) {
      return res.status(400).json({ error: 'Email, token, and new password are required' });
    }
    if (new_password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ where: { email: normalizedEmail } });

    if (!user || !user.reset_token || !user.reset_token_expires) {
      return res.status(401).json({ error: 'Invalid or expired reset token' });
    }

    const now = new Date();
    const expires = new Date(user.reset_token_expires);
    if (now > expires || user.reset_token !== token) {
      return res.status(401).json({ error: 'Invalid or expired reset token' });
    }

    const hashed = await bcrypt.hash(new_password, 10);
    await user.update({
      password: hashed,
      reset_token: null,
      reset_token_expires: null
    });

    return res.json({ message: 'Password has been reset successfully.' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

module.exports = router;
