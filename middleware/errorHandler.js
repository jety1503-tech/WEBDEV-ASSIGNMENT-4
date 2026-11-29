const AppError = require('../utils/AppError');
const { isProduction } = require('../config/env');

function notFound(req, res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ success: false, error: err.message, details: err.details });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: 'Malformed JSON body' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'Request body too large' });
  }
  console.error('[error]', err);
  res.status(500).json({
    success: false,
    error: isProduction ? 'Internal server error' : err.message,
  });
}

module.exports = { notFound, errorHandler };
