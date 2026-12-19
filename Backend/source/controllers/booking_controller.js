const bookingService = require('../services/booking_service');
const audit = require('../services/audit_service');
const { asyncHandler } = require('../middleware/error_handler');

exports.create = asyncHandler(async (req, res) => {
  res.status(201).json({ booking: await bookingService.createBooking(req.user, req.body) });
});

exports.list = asyncHandler(async (req, res) => {
  res.json({ items: await bookingService.listBookings(req.user.id, req.query.scope) });
});

exports.get = asyncHandler(async (req, res) => {
  res.json({ booking: await bookingService.getBooking(req.user, req.params.id) });
});

exports.cancel = asyncHandler(async (req, res) => {
  const result = await bookingService.cancelBooking(req.params.id, { userId: req.user.id });
  await audit.log({ actorId: req.user.id, action: 'booking.cancel', entityType: 'booking', entityId: req.params.id, details: { result: result.status }, ip: req.ip });
  res.json(result);
});