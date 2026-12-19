const ticketService = require('../services/ticket_service');
const qrService = require('../services/qr_services');
const { asyncHandler } = require('../middleware/error_handler');

exports.get = asyncHandler(async (req, res) => {
  const data = await ticketService.loadForUser(req.user, req.params.bookingId);
  const { qr_token: token, user_id: userId, ticket_id: ticketId, ...ticket } = data;
  res.json({ ticket: { ...ticket, qr_data_url: await qrService.toDataUrl(token) } });
});

exports.pdf = asyncHandler(async (req, res) => {
  const data = await ticketService.loadForUser(req.user, req.params.bookingId);
  const filePath = await ticketService.ensurePdf(data);
  res.download(filePath, `SkyRoute-${data.pnr}.pdf`);
});

exports.qr = asyncHandler(async (req, res) => {
  const data = await ticketService.loadForUser(req.user, req.params.bookingId);
  res.type('png').set('Cache-Control', 'private, no-store').send(await qrService.toPngBuffer(data.qr_token));
});

exports.verify = asyncHandler(async (req, res) => {
  res.json(await ticketService.verifyPublic(req.query.token));
});

exports.scan = asyncHandler(async (req, res) => {
  res.json(await ticketService.scan(req.body.token, req.user.id));
});