const router = require('express').Router();
const Joi = require('joi');
const ctrl = require('../controllers/assistant_controller');
const { optionalAuth } = require('../middleware/authentic');
const { validate } = require('../middleware/validate');
const { assistantLimiter } = require('../middleware/rateLimit');

const askSchema = Joi.object({ message: Joi.string().trim().min(1).max(300).required() });

router.post('/ask', assistantLimiter, optionalAuth, validate(askSchema), ctrl.ask);

module.exports = router;