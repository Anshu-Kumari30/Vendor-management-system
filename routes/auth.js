const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { JWT_SECRET, verify_token, accessLevelOf, isSeciRole, canEditFiles, canCreateProject } = require('../middleware/auth');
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

module.exports = router;
