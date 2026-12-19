const router = require('express').Router();
const Joi = require('joi');
const ctrl = require('../controllers/booking_controller');
const { verifyJWT } = require('../middleware/authentic');
const { validate } = require('../middleware/validate');


const passenger = Joi.object({
  full_name: Joi.string().trim().min(2).max(100).pattern(/^[A-Za-z][A-Za-z .'-]*$/).required()
    .messages({ 'string.pattern.base': 'full_name may contain only letters, spaces, dots, hyphens and apostrophes' }),
  age: Joi.number().integer().min(0).max(120).required(),
  gender: Joi.string().valid('male', 'female', 'other').required(),
  seat_id: Joi.number().integer().positive(),
});
const createSchema = Joi.object({
  flight_id: Joi.number().integer().positive().required(),
  passengers: Joi.array().items(passenger).min(1).max(9).required(),
  offer_code: Joi.string().trim().max(30),
});
const listSchema = Joi.object({ scope: Joi.string().valid('upcoming', 'past', 'cancelled', 'pending', 'all').default('all') });
const idParam = Joi.object({ id: Joi.number().integer().positive().required() });

router.use(verifyJWT);
router.post('/', validate(createSchema), ctrl.create);
router.get('/', validate(listSchema, 'query'), ctrl.list);
router.get('/:id', validate(idParam, 'params'), ctrl.get);
router.post('/:id/cancel', validate(idParam, 'params'), ctrl.cancel);

module.exports = router;