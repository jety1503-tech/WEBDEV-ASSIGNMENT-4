const AppError = require('../utils/AppError');
const db = require('../utils/db');
const { verifyToken, describeTokenError } = require('../utils/token');

/** Requires a valid, non-revoked JWT in "Authorization: Bearer <token>". */
function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new AppError(401, 'Authentication required. Send "Authorization: Bearer <token>".'));
  }

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    return next(new AppError(401, describeTokenError(err)));
  }

  // Load the user fresh so deleted users / role changes take effect immediately.
  const user = db.findOne('users', (u) => u.id === payload.sub);
  if (!user) return next(new AppError(401, 'User no longer exists'));

  req.user = { id: user.id, username: user.username, role: user.role };
  req.tokenPayload = payload;
  next();
}

/** Role-based access control. Use after authenticate(): authorize('admin'). */
function authorize(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, `Access denied. Requires role: ${roles.join(' or ')}`));
    }
    next();
  };
}

module.exports = { authenticate, authorize };
