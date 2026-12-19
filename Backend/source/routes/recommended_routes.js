const router = require('express').Router();
const Joi = require('joi');
const ctrl = require('../controllers/recommender');
const { optionalAuth } = require('../middleware/authentic');
const { validate } = require('../middleware/validate');

const querySchema = Joi.object({
  origin: Joi.string().trim().uppercase().length(3).required(),
  destination: Joi.string().trim().uppercase().length(3).required(),
  date: Joi.date().iso().required(),
  passengers: Joi.number().integer().min(1).max(9).default(1),
  limit: Joi.number().integer().min(1).max(20).default(10),
});
const kindParam = Joi.object({ kind: Joi.string().valid('best', 'cheapest', 'fastest').required() });

router.use(optionalAuth);
router.get('/alternatives', validate(querySchema, 'query'), ctrl.alternatives);
router.get('/:kind', validate(kindParam, 'params'), validate(querySchema, 'query'), ctrl.byKind);

module.exports = router;