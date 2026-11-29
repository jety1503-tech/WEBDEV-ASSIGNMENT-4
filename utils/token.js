/**
 * JWT helpers: sign, verify, and revoke (logout) tokens.
 * Each token carries a unique "jti" so it can be revoked individually.
 */
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config/env');
const db = require('./db');

// Housekeeping: revoked tokens that have already expired no longer need storing.
db.removeWhere('revokedTokens', (t) => t.exp * 1000 < Date.now());

function signToken(user) {
  return jwt.sign({ username: user.username, role: user.role }, config.jwtSecret, {
    algorithm: 'HS256',
    subject: user.id,
    expiresIn: config.jwtExpiresIn,
    jwtid: crypto.randomUUID(),
  });
}

/** Throws JsonWebTokenError / TokenExpiredError / RevokedTokenError. */
function verifyToken(token) {
  const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  if (db.findOne('revokedTokens', (t) => t.jti === payload.jti)) {
    const err = new Error('Token has been revoked');
    err.name = 'RevokedTokenError';
    throw err;
  }
  return payload;
}

function revokeToken(payload) {
  db.insert('revokedTokens', { jti: payload.jti, exp: payload.exp });
}

function describeTokenError(err) {
  if (err.name === 'TokenExpiredError') return 'Token expired';
  if (err.name === 'RevokedTokenError') return 'Token has been revoked';
  return 'Invalid token';
}

module.exports = { signToken, verifyToken, revokeToken, describeTokenError };
