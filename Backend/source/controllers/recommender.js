const recommender = require('../services/recommended_client');
const { asyncHandler } = require('../middleware/error_handler');

exports.byKind = asyncHandler(async (req, res) => {
  res.json(await recommender.recommend(req.params.kind, req.query, req.user));
});

exports.alternatives = asyncHandler(async (req, res) => {
  res.json(await recommender.alternatives(req.query, req.user));
});