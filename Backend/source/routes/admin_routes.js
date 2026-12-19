const router = require('express').Router();
const Joi = require('joi');
const ctrl = require('../controllers/admin_controller');
const { verifyJWT } = require('../middleware/authentic');
const { requireRole } = require('../middleware/role');
const { validate } = require('../middleware/validate');

const idParam = Joi.object({ id: Joi.number().integer().positive().required() });
const pageQuery = Joi.object({
  page: Joi.number().integer().min(1),
  limit: Joi.number().integer().min(1).max(100),
  q: Joi.string().trim().max(100),
  status: Joi.string().trim().uppercase().max(20),
  method: Joi.string().trim().lowercase().valid('upi', 'card', 'netbanking', 'wallet'),
});
const userUpdate = Joi.object({
  role: Joi.string().valid('user', 'admin', 'gate_staff'),
  is_active: Joi.boolean(),
}).min(1);
const flightActive = Joi.object({ is_active: Joi.boolean().required() });

router.use(verifyJWT, requireRole('admin'));

router.get('/stats', ctrl.stats);
router.get('/users', validate(pageQuery, 'query'), ctrl.listUsers);
router.patch('/users/:id', validate(idParam, 'params'), validate(userUpdate), ctrl.updateUser);
router.post('/users/:id/reset-link', validate(idParam, 'params'), ctrl.createResetLink);
router.get('/bookings', validate(pageQuery, 'query'), ctrl.listBookings);
router.post('/bookings/:id/cancel', validate(idParam, 'params'), ctrl.cancelBooking);
router.get('/payments', validate(pageQuery, 'query'), ctrl.listPayments);
router.get('/flights', validate(pageQuery, 'query'), ctrl.listFlights);
router.patch('/flights/:id', validate(idParam, 'params'), validate(flightActive), ctrl.setFlightActive);
router.get('/audit-logs', validate(pageQuery, 'query'), ctrl.auditLogs);

module.exports = router;