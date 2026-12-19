const router = require('express').Router();
const Joi = require('joi');
const ctrl = require('../controllers/flight_contorllers');
const { optionalAuth } = require('../middleware/authentic');
const { validate } = require('../middleware/validate');

const searchSchema = Joi.object({
  origin: Joi.string().trim().uppercase().length(3).required(),
  destination: Joi.string().trim().uppercase().length(3).required(),
  date: Joi.date().iso().raw().required(),
  passengers: Joi.number().integer().min(1).max(9).default(1),
  cabin_class: Joi.string().valid('economy', 'premium_economy', 'business'),
  sort: Joi.string().valid('cheapest', 'fastest', 'best', 'fewest_stops'),
});
const idParam = Joi.object({ id: Joi.number().integer().positive().required() });

router.use(optionalAuth);
router.get('/search', validate(searchSchema, 'query'), ctrl.search);
router.get('/airports', ctrl.airports);
router.get('/:id/seats', validate(idParam, 'params'), ctrl.seats);
router.get('/:id/price-trend', validate(idParam, 'params'), ctrl.priceTrend);
router.get('/:id/delay-risk', validate(idParam, 'params'), ctrl.delayRisk);
router.get('/:id/advice', validate(idParam, 'params'), ctrl.priceAdvice);
router.get('/:id', validate(idParam, 'params'), ctrl.details);

module.exports = router;