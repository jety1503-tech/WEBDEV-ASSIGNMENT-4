const bcrypt = require('bcrypt');
const crypto = require('crypto');
const config = require('../config/env');
const db = require('../utils/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { signToken, revokeToken } = require('../utils/token');
const v = require('../utils/validate');
const appEvents = require('../events/appEvents');

// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-1', config.saltRounds);

const publicUser = ({ id, username, email, role, createdAt }) => ({ id, username, email, role, createdAt });

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const signup = asyncHandler(async (req, res) => {
  const { username, email, password, adminCode } = req.body || {};

  const errors = v.collect(v.validateUsername(username), v.validateEmail(email), v.validatePassword(password));
  if (errors.length) throw new AppError(400, 'Validation failed', errors);

  const cleanEmail = email.trim().toLowerCase();
  const cleanName = username.trim();

  if (db.findOne('users', (u) => u.email === cleanEmail)) throw new AppError(409, 'Email is already registered');
  if (db.findOne('users', (u) => u.username.toLowerCase() === cleanName.toLowerCase())) {
    throw new AppError(409, 'Username is already taken');
  }

  // RBAC: a role is never taken from the request body; only a valid secret code grants "admin".
  let role = 'user';
  if (adminCode !== undefined && adminCode !== '') {
    if (!config.adminSignupCode || !safeEqual(adminCode, config.adminSignupCode)) {
      throw new AppError(403, 'Invalid admin code');
    }
    role = 'admin';
  }

  const passwordHash = await bcrypt.hash(password, config.saltRounds);
  const user = db.insert('users', {
    username: cleanName,
    email: cleanEmail,
    passwordHash,
    role,
    createdAt: new Date().toISOString(),
  });

  appEvents.emit('user:signup', user);
  res.status(201).json({ success: true, message: 'Account created successfully', user: publicUser(user) });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    throw new AppError(400, 'email and password are required');
  }

  const cleanEmail = email.trim().toLowerCase();
  const user = db.findOne('users', (u) => u.email === cleanEmail);
  const match = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

  if (!user || !match) {
    appEvents.emit('user:login_failed', { email: cleanEmail });
    throw new AppError(401, 'Invalid email or password');
  }

  appEvents.emit('user:login', user);
  res.json({
    success: true,
    message: 'Login successful',
    token: signToken(user),
    tokenType: 'Bearer',
    expiresIn: config.jwtExpiresIn,
    user: publicUser(user),
  });
});

const logout = (req, res) => {
  revokeToken(req.tokenPayload);
  appEvents.emit('user:logout', req.user);
  res.json({ success: true, message: 'Logged out. This token can no longer be used.' });
};

const me = (req, res) => {
  const user = db.findOne('users', (u) => u.id === req.user.id);
  res.json({ success: true, user: publicUser(user) });
};

module.exports = { signup, login, logout, me, publicUser };
