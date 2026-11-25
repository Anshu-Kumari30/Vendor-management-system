const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { UserDepartment } = require('../models/Department');

const JWT_SECRET = process.env.JWT_SECRET || 'vendor-system-secret-key-2026';

function verify_token(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) return res.status(401).json({ error: 'No token provided' });

  const token = authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Invalid token format' });

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err) return res.status(401).json({ error: 'Invalid or expired token' });
    try {
      const user = await User.findByPk(decoded.id);
      if (!user || !user.isActive) return res.status(401).json({ error: 'User not found or inactive' });
      req.user = user;
      next();
    } catch (e) {
      res.status(500).json({ error: 'Server error during authentication' });
    }
  });
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied: insufficient role' });
    }
    next();
  };
}

const SECI_ROLES = ['admin', 'reviewer', 'approver', 'hod'];

const ACCEPTOR_ROLES = ['admin', 'acceptor', 'hod', 'checker', 'reviewer', 'approver'];

function accessLevelOf(user) {
  if (!user) return 'view';
  if (user.role === 'admin') return 'head';
  return user.accessLevel || 'view';
}

function isSeciRole(user) {
  return !!user && SECI_ROLES.includes(user.role);
}

function canEditFiles(user) {
  const level = accessLevelOf(user);
  return level === 'edit' || level === 'head';
}

function canCreateProject(user) {
  return accessLevelOf(user) === 'head';
}

// Acceptance workflow roles: acceptor, hod, checker, admin, reviewer, approver
function requireAcceptorOrAbove(...extraRoles) {
  const allowed = [...ACCEPTOR_ROLES, ...extraRoles];
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied: acceptor or above role required' });
    }
    next();
  };
}

function requireAdminPanel(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
  if (req.user.role === 'admin' || req.user.accessLevel === 'head') return next();
  return res.status(403).json({ error: 'Admin panel access required' });
}

function requireFileEdit(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
  if (!canEditFiles(req.user)) {
    return res.status(403).json({ error: 'View access can only read files' });
  }
  next();
}

// All roles can view: admin, acceptor, hod, checker, vendor
function requireAllRoles(...extraRoles) {
  const allowed = ['admin', 'acceptor', 'hod', 'checker', 'vendor', 'reviewer', 'approver', ...extraRoles];
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied: insufficient role' });
    }
    next();
  };
}

// Get user's access level for a specific department
async function getDepartmentAccessLevel(userId, departmentId) {
  if (!userId || !departmentId) return 'no access';
  try {
    const mapping = await UserDepartment.findOne({ where: { userId, departmentId } });
    return mapping ? mapping.accessLevel : 'no access';
  } catch (e) {
    return 'no access';
  }
}

// Check if user has at least the given access level for a department
// Level hierarchy: no access < view < edit < head
const LEVEL_RANK = { 'no access': 0, view: 1, edit: 2, head: 3 };
async function hasDepartmentAccess(userId, departmentId, minLevel = 'view') {
  const level = await getDepartmentAccessLevel(userId, departmentId);
  return (LEVEL_RANK[level] || 0) >= (LEVEL_RANK[minLevel] || 0);
}

module.exports = {
  verify_token,
  requireRole,
  requireAdminPanel,
  requireFileEdit,
  requireAcceptorOrAbove,
  requireAllRoles,
  accessLevelOf,
  isSeciRole,
  canEditFiles,
  canCreateProject,
  SECI_ROLES,
  ACCEPTOR_ROLES,
  JWT_SECRET,
  getDepartmentAccessLevel,
  hasDepartmentAccess,
  LEVEL_RANK
};
