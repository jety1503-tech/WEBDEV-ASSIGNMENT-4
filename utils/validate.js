/** Small input validators. Each returns an error string, or null when valid. */

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const validateUsername = (v) =>
  typeof v === 'string' && USERNAME_RE.test(v.trim())
    ? null
    : 'username must be 3-20 characters (letters, numbers, underscore)';

const validateEmail = (v) =>
  typeof v === 'string' && v.length <= 254 && EMAIL_RE.test(v.trim()) ? null : 'a valid email is required';

const validatePassword = (v) =>
  typeof v === 'string' && v.length >= 8 && v.length <= 72 && /[A-Za-z]/.test(v) && /\d/.test(v)
    ? null
    : 'password must be 8-72 characters and contain a letter and a number';

const validateTitle = (v) =>
  typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 100
    ? null
    : 'title is required (max 100 characters)';

const validateContent = (v) =>
  typeof v === 'string' && v.length <= 5000 ? null : 'content must be a string (max 5000 characters)';

const validateTags = (v) =>
  Array.isArray(v) && v.length <= 10 && v.every((t) => typeof t === 'string' && t.trim().length > 0 && t.length <= 30)
    ? null
    : 'tags must be an array of up to 10 short strings';

const collect = (...errors) => errors.filter(Boolean);

module.exports = {
  validateUsername,
  validateEmail,
  validatePassword,
  validateTitle,
  validateContent,
  validateTags,
  collect,
};
