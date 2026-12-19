const gateway = require('../payments/gateway');
const regionService = require('../payments/region_service');
const { HttpError, asyncHandler } = require('../middleware/error_handler');

exports.regions = asyncHandler(async (req, res) => {
  res.json({ items: await regionService.listRegions() });
});

// The payment tabs shown at checkout depend on the user's country
exports.methods = asyncHandler(async (req, res) => {
  const regionCode = await regionService.getUserRegionCode(req.user.id);
  const checkout = await regionService.getCheckoutOptions(regionCode);
  if (!checkout.region) throw new HttpError(400, 'Payments are not available for your country');
  res.json(checkout);
});

exports.createOrder = asyncHandler(async (req, res) => {
  const key = req.get('Idempotency-Key');
  res.status(201).json({ order: await gateway.createOrder(req.user, req.body.booking_id, key ? key.slice(0, 80) : null) });
});

exports.pay = asyncHandler(async (req, res) => {
  const result = await gateway.executePayment(req.user, req.body);
  res.status(result.status === 'PAID' ? 200 : 402).json(result);
});

exports.status = asyncHandler(async (req, res) => {
  res.json({ payment: await gateway.getOrderStatus(req.user, req.params.orderId) });
});