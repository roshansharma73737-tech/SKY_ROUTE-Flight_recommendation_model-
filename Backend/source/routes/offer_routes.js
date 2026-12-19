const router = require('express').Router();
const Joi = require('joi');
const ctrl = require('../controllers/offer_controller');
const { verifyJWT } = require('../middleware/authentic');
const { validate } = require('../middleware/validate');

const validateSchema = Joi.object({
  code: Joi.string().trim().max(30).required(),
  amount: Joi.number().positive().max(10000000).required(),
});

router.get('/', ctrl.list);
router.post('/validate', verifyJWT, validate(validateSchema), ctrl.validate);

module.exports = router;