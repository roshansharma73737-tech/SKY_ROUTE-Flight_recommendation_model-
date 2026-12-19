const { query } = require('../configure/db');
const authService = require('../services/authentic_services');
const regionService = require('../payments/region_service');
const { HttpError, asyncHandler } = require('../middleware/error_handler');

exports.me = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM app.users WHERE id = $1', [req.user.id]);
  if (!rows[0]) throw new HttpError(404, 'User not found');
  res.json({ user: authService.publicUser(rows[0]) });
});

exports.updateMe = asyncHandler(async (req, res) => {
  const { full_name: fullName, phone, country_code: country } = req.body;
  if (country && !(await regionService.getRegion(country))) throw new HttpError(400, 'Selected country is not supported');
  const { rows } = await query(
    `UPDATE app.users SET full_name = COALESCE($2, full_name), phone = COALESCE($3, phone),
            country_code = COALESCE($4, country_code), updated_at = now()
      WHERE id = $1 RETURNING *`,
    [req.user.id, fullName || null, phone || null, country || null]
  );
  res.json({ user: authService.publicUser(rows[0]) });
});

exports.changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user.id, req.body.current_password, req.body.new_password);
  res.json({ message: 'Password changed. Please log in again.' });
});

exports.loginHistory = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT success, failure_reason, ip_address, user_agent, created_at
       FROM app.login_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`,
    [req.user.id]
  );
  res.json({ items: rows });
});

exports.listPassengers = asyncHandler(async (req, res) => {
  const { rows } = await query(
    'SELECT id, full_name, dob, gender, id_type, id_number_masked FROM app.saved_passengers WHERE user_id = $1 ORDER BY id',
    [req.user.id]
  );
  res.json({ items: rows });
});

exports.addPassenger = asyncHandler(async (req, res) => {
  const count = await query('SELECT count(*)::int AS n FROM app.saved_passengers WHERE user_id = $1', [req.user.id]);
  if (count.rows[0].n >= 20) throw new HttpError(409, 'You can save up to 20 passengers');
  const { full_name: name, dob, gender, id_type: idType, id_number: idNumber } = req.body;
  // Only the last 4 characters of an ID number are kept
  const masked = idNumber ? `${'*'.repeat(Math.max(0, idNumber.length - 4))}${idNumber.slice(-4)}` : null;
  const { rows } = await query(
    `INSERT INTO app.saved_passengers (user_id, full_name, dob, gender, id_type, id_number_masked)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, full_name, dob, gender, id_type, id_number_masked`,
    [req.user.id, name, dob || null, gender || null, idType || null, masked]
  );
  res.status(201).json({ passenger: rows[0] });
});

exports.deletePassenger = asyncHandler(async (req, res) => {
  const result = await query('DELETE FROM app.saved_passengers WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!result.rowCount) throw new HttpError(404, 'Saved passenger not found');
  res.json({ message: 'Removed' });
});