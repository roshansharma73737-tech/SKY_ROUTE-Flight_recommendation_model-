const jwt = require('jsonwebtoken');
const { jwt: jwtConfig } = require('../configure/env');
const { HttpError } = require('./error_handler');

function readToken(req) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

const decode = (token) => jwt.verify(token, jwtConfig.secret, { issuer: 'skyroute' });
const toUser = (payload) => ({ id: Number(payload.sub), role: payload.role, country: payload.cc });

// Login required
function verifyJWT(req, res, next) {
  const token = readToken(req);
  if (!token) return next(new HttpError(401, 'Authentication required'));
  try {
    req.user = toUser(decode(token));
    return next();
  } catch (err) {
    return next(new HttpError(401, err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token'));
  }
}

// Guests allowed; logged-in users are recognised when a valid token is sent
function optionalAuth(req, res, next) {
  const token = readToken(req);
  if (token) {
    try {
      req.user = toUser(decode(token));
    } catch {
      /* ignore: treated as a guest */
    }
  }
  next();
}

module.exports = { verifyJWT, optionalAuth };