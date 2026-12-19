const offerService = require('../services/offer_service');
const { asyncHandler } = require('../middleware/error_handler');

exports.list = asyncHandler(async (req, res) => {
  res.json({ items: await offerService.listActive() });
});

// Preview of a discount before booking (amount in rupees)
exports.validate = asyncHandler(async (req, res) => {
  const basePaise = Math.round(req.body.amount * 100);
  const { offer, discountPaise } = await offerService.check(req.body.code, req.user.id, basePaise);
  res.json({ offer, discount: (discountPaise / 100).toFixed(2) });
});