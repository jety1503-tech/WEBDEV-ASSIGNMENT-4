/**
 * Central place for environment configuration (dotenv).
 * Fails fast if a required secret is missing.
 */
const path = require('path');
const dotenv = require('dotenv');

const root = path.join(__dirname, '..');
dotenv.config({ path: path.join(root, '.env') });

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error(
    '[config] JWT_SECRET is missing or too short (min 16 chars). ' +
      'Copy .env.example to .env and set a strong value.'
  );
  process.exit(1);
}

module.exports = Object.freeze({
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
  saltRounds: Number(process.env.BCRYPT_SALT_ROUNDS) || 10,
  adminSignupCode: process.env.ADMIN_SIGNUP_CODE || '',
  dbFile: path.resolve(root, process.env.DB_FILE || 'data/db.json'),
  logDir: path.resolve(root, process.env.LOG_DIR || 'logs'),
  corsOrigin: process.env.CORS_ORIGIN || '',
  isProduction: process.env.NODE_ENV === 'production',
});
