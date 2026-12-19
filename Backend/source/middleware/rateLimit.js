const rateLimit = require('express-rate-limit');

const make = (windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: message },
  });

module.exports = {
  generalLimiter: make(15 * 60 * 1000, 300, 'Too many requests, please try again later'),
  authLimiter: make(15 * 60 * 1000, 20, 'Too many attempts, please try again in a few minutes'),
  registerLimiter: make(60 * 60 * 1000, 10, 'Too many accounts created from this address, try again later'),
  paymentLimiter: make(10 * 60 * 1000, 30, 'Too many payment attempts, please wait a few minutes'),
  assistantLimiter: make(60 * 1000, 20, 'You are sending messages too quickly'),
  verifyLimiter: make(60 * 1000, 30, 'Too many verification requests'),
};