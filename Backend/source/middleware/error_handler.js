const logger = require('../untils/logger');

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Express 4 does not catch rejected promises, so async handlers are wrapped
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON in request body' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body too large' });
  }
  if (typeof err.code === 'string' && err.code.startsWith('22')) {
    return res.status(400).json({ error: 'Invalid value' }); // bad date, number out of range, wrong format
  }

  // PostgreSQL errors
  if (err.code === '23505') return res.status(409).json({ error: 'Record already exists' });
  if (err.code === '23503') return res.status(400).json({ error: 'Related record not found' });
  if (err.code === '23514') return res.status(400).json({ error: 'Invalid value' });
  if (err.code === '57014') return res.status(503).json({ error: 'Request timed out, please try again' });

  const status = err.status || err.statusCode || 500;
  if (status >= 500) logger.error(`${req.method} ${req.originalUrl} -> ${status}`, err);

  const body = { error: status >= 500 && !(err instanceof HttpError) ? 'Internal server error' : err.message };
  if (err.details) body.details = err.details;
  return res.status(status).json(body);
}

module.exports = errorHandler;
module.exports.HttpError = HttpError;
module.exports.asyncHandler = asyncHandler;