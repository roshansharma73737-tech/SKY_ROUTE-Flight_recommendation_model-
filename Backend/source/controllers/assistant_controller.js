const recommender = require('../services/recommended_client');
const { asyncHandler } = require('../middleware/error_handler');

exports.ask = asyncHandler(async (req, res) => {
  res.json(await recommender.askAssistant(req.body.message, req.user));
});