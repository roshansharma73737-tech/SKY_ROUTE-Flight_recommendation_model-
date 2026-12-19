const { query } = require('../configure/db');
const recommender = require('../services/recommended_client');
const { HttpError, asyncHandler } = require('../middleware/error_handler');

exports.search = asyncHandler(async (req, res) => res.json(await recommender.searchFlights(req.query, req.user)));
exports.details = asyncHandler(async (req, res) => res.json(await recommender.getFlight(req.params.id, req.user)));
exports.priceTrend = asyncHandler(async (req, res) => res.json(await recommender.priceTrend(req.params.id, req.user)));
exports.delayRisk = asyncHandler(async (req, res) => res.json(await recommender.delayRisk(req.params.id, req.user)));
exports.priceAdvice = asyncHandler(async (req, res) => res.json(await recommender.priceAdvice(req.params.id, req.user)));

// The seat map is read straight from the database
exports.seats = asyncHandler(async (req, res) => {
  const flight = await query(
    'SELECT id, flight_number, current_price, available_seats, total_seats FROM flightdata.flights WHERE id = $1 AND is_active',
    [req.params.id]
  );

// Airports for the search form dropdowns
exports.airports = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT code, city, name, state FROM flightdata.airports ORDER BY city');
  res.json({ items: rows.map((r) => ({ ...r, code: r.code.trim() })) });
});

  if (!flight.rows[0]) throw new HttpError(404, 'Flight not found');
  const seats = await query(
    'SELECT id, seat_no, seat_type, extra_price, is_available FROM flightdata.seats WHERE flight_id = $1 ORDER BY id',
    [req.params.id]
  );
  res.json({ flight: flight.rows[0], seats: seats.rows });
});