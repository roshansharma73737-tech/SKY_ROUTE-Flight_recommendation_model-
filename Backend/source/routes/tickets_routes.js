const router = require('express').Router();
const Joi = require('joi');
const ctrl = require('../controllers/ticket_controller');
const { verifyJWT } = require('../middleware/authentic');
const { requireRole } = require('../middleware/role');
const { validate } = require('../middleware/validate');
const { verifyLimiter } = require('../middleware/rateLimit');

const tokenQuery = Joi.object({ token: Joi.string().max(600).required() });
const tokenBody = Joi.object({ token: Joi.string().max(600).required() });
const bookingParam = Joi.object({ bookingId: Joi.number().integer().positive().required() });

// Public authenticity check (no login needed, rate limited)
router.get('/verify', verifyLimiter, validate(tokenQuery, 'query'), ctrl.verify);

// Gate staff: scan and mark a ticket as used
router.post('/scan', verifyJWT, requireRole('gate_staff', 'admin'), validate(tokenBody), ctrl.scan);

// Ticket owner (or admin)
router.get('/:bookingId/pdf', verifyJWT, validate(bookingParam, 'params'), ctrl.pdf);
router.get('/:bookingId/qr.png', verifyJWT, validate(bookingParam, 'params'), ctrl.qr);
router.get('/:bookingId', verifyJWT, validate(bookingParam, 'params'), ctrl.get);

module.exports = router;