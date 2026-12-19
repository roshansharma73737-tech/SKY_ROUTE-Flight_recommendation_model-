const authService = require('../services/authentic_services');
const { asyncHandler } = require('../middleware/error_handler');

const meta = (req) => ({ ip: req.ip, userAgent: (req.get('user-agent') || '').slice(0, 255) });

exports.register = asyncHandler(async (req, res) => {
  const user = await authService.register(req.body);
  res.status(201).json({ user });
});

exports.login = asyncHandler(async (req, res) => {
  res.json(await authService.login(req.body, meta(req)));
});

exports.refresh = asyncHandler(async (req, res) => {
  res.json(await authService.refresh(req.body.refresh_token, meta(req)));
});

exports.logout = asyncHandler(async (req, res) => {
  await authService.logout(req.body.refresh_token);
  res.json({ message: 'Logged out' });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword(req.body.token, req.body.new_password);
  res.json({ message: 'Password updated. Please log in with your new password.' });
});