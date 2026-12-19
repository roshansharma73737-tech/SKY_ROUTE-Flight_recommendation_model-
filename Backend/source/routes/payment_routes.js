const router = require('express').Router();
const Joi = require('joi');
const ctrl = require('../controllers/payment_controller');
const { verifyJWT } = require('../middleware/authentic');
const { validate } = require('../middleware/validate');
const { paymentLimiter } = require('../middleware/rateLimit');

const createSchema = Joi.object({ booking_id: Joi.number().integer().positive().required() });

const paySchema = Joi.object({
  order_id: Joi.string().pattern(/^order_[a-f0-9]{18}$/).required(),
  method: Joi.string().valid('upi', 'card', 'netbanking', 'wallet').required(),
  option_code: Joi.string().trim().max(30),
  upi: Joi.object({ vpa: Joi.string().trim().max(100).required() })
    .when('method', { is: 'upi', then: Joi.required(), otherwise: Joi.forbidden() }),
  card: Joi.object({
    number: Joi.string().pattern(/^[0-9 ]{12,23}$/).required(),
    name: Joi.string().trim().min(2).max(60).required(),
    expiry_month: Joi.number().integer().min(1).max(12).required(),
    expiry_year: Joi.number().integer().min(0).max(2100).required(),
    cvv: Joi.string().pattern(/^\d{3}$/).required(),
  }).when('method', { is: 'card', then: Joi.required(), otherwise: Joi.forbidden() }),
});
const orderParam = Joi.object({ orderId: Joi.string().pattern(/^order_[a-f0-9]{18}$/).required() });

router.get('/regions', ctrl.regions); // public: used by the register page
router.use(verifyJWT);
router.get('/methods', ctrl.methods);
router.post('/create', paymentLimiter, validate(createSchema), ctrl.createOrder);
router.post('/pay', paymentLimiter, validate(paySchema), ctrl.pay);
router.get('/:orderId/status', validate(orderParam, 'params'), ctrl.status);

module.exports = router;