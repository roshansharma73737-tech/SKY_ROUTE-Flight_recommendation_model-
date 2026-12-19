const router = require('express').Router();
const Joi = require('joi');
const ctrl = require('../controllers/user_controllers');
const { verifyJWT } = require('../middleware/authentic');
const { validate } = require('../middleware/validate');

const updateSchema = Joi.object({
  full_name: Joi.string().trim().min(2).max(100),
  phone: Joi.string().trim().pattern(/^\+?[0-9]{10,14}$/),
  country_code: Joi.string().trim().uppercase().length(2),
}).min(1);
const passwordSchema = Joi.object({
  current_password: Joi.string().max(72).required(),
  new_password: Joi.string().min(8).max(72).pattern(/[A-Za-z]/).pattern(/[0-9]/).required()
    .messages({ 'string.pattern.base': 'new_password must contain at least one letter and one number' }),
});
const passengerSchema = Joi.object({
  full_name: Joi.string().trim().min(2).max(100).required(),
    dob: Joi.date().iso().max('now').raw(),
  gender: Joi.string().valid('male', 'female', 'other'),
  id_type: Joi.string().valid('aadhaar', 'passport', 'driving_licence', 'voter_id', 'pan'),
  id_number: Joi.string().trim().min(4).max(30),
});
const idParam = Joi.object({ id: Joi.number().integer().positive().required() });

router.use(verifyJWT);
router.get('/me', ctrl.me);
router.put('/me', validate(updateSchema), ctrl.updateMe);
router.put('/me/password', validate(passwordSchema), ctrl.changePassword);
router.get('/me/login-history', ctrl.loginHistory);
router.get('/me/passengers', ctrl.listPassengers);
router.post('/me/passengers', validate(passengerSchema), ctrl.addPassenger);
router.delete('/me/passengers/:id', validate(idParam, 'params'), ctrl.deletePassenger);

module.exports = router;