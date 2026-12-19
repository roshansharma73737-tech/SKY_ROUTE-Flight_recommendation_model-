const router = require('express').Router();
const Joi = require('joi');
const ctrl = require('../controllers/authentic_controllers');
const { validate } = require('../middleware/validate');
const { authLimiter, registerLimiter } = require('../middleware/rateLimit');

const password = Joi.string().min(8).max(72).pattern(/[A-Za-z]/).pattern(/[0-9]/)
  .messages({ 'string.pattern.base': 'password must contain at least one letter and one number' });

const registerSchema = Joi.object({
  full_name: Joi.string().trim().min(2).max(100).required(),
  email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(150).required(),
  phone: Joi.string().trim().pattern(/^\+?[0-9]{10,14}$/).optional(),
  password: password.required(),
  country_code: Joi.string().trim().uppercase().length(2).default('IN'),
});
const loginSchema = Joi.object({
  email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).required(),
  password: Joi.string().max(72).required(),
});
const tokenSchema = Joi.object({ refresh_token: Joi.string().hex().length(96).required() });
const resetSchema = Joi.object({
  token: Joi.string().hex().length(64).required(),
  new_password: password.required(),
});

router.post('/register', registerLimiter, validate(registerSchema), ctrl.register);
router.post('/login', authLimiter, validate(loginSchema), ctrl.login);
router.post('/refresh', authLimiter, validate(tokenSchema), ctrl.refresh);
router.post('/logout', validate(tokenSchema), ctrl.logout);
router.post('/reset-password', authLimiter, validate(resetSchema), ctrl.resetPassword);

module.exports = router;