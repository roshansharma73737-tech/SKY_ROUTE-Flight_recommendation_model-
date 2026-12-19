const { query } = require('../configure/db');
const authService = require('../services/authentic_services');
const bookingService = require('../services/booking_service');
const audit = require('../services/audit_service');
const { HttpError, asyncHandler } = require('../middleware/error_handler');

function paging(q) {
  const limit = Math.min(Math.max(parseInt(q.limit, 10) || 20, 1), 100);
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  return { limit, page, offset: (page - 1) * limit };
}

const like = (q) => (q ? `%${String(q).replace(/[%_]/g, '')}%` : null);

exports.stats = asyncHandler(async (req, res) => {
  const [totals, daily, byMethod, byStatus] = await Promise.all([
    query(`SELECT
        (SELECT count(*) FROM app.users)::int AS users,
        (SELECT count(*) FROM app.bookings WHERE status = 'CONFIRMED')::int AS confirmed_bookings,
        (SELECT count(*) FROM app.bookings WHERE status = 'PENDING')::int AS pending_bookings,
        (SELECT COALESCE(sum(amount_paise), 0) FROM app.payments WHERE status = 'PAID')::bigint AS revenue_paise,
        (SELECT COALESCE(sum(amount_paise), 0) FROM app.refunds WHERE status = 'PROCESSED')::bigint AS refunded_paise`),
    query(`SELECT to_char(date_trunc('day', paid_at), 'YYYY-MM-DD') AS day, sum(amount_paise)::bigint AS paise, count(*)::int AS payments
             FROM app.payments WHERE status = 'PAID' AND paid_at > now() - interval '14 days' GROUP BY 1 ORDER BY 1`),
    query(`SELECT method, count(*)::int AS payments, sum(amount_paise)::bigint AS paise
             FROM app.payments WHERE status = 'PAID' GROUP BY method ORDER BY paise DESC`),
    query('SELECT status, count(*)::int AS bookings FROM app.bookings GROUP BY status ORDER BY status'),
  ]);
  const t = totals.rows[0];
  res.json({
    users: t.users,
    confirmed_bookings: t.confirmed_bookings,
    pending_bookings: t.pending_bookings,
    revenue: (Number(t.revenue_paise) / 100).toFixed(2),
    refunded: (Number(t.refunded_paise) / 100).toFixed(2),
    daily_revenue: daily.rows.map((r) => ({ day: r.day, amount: (Number(r.paise) / 100).toFixed(2), payments: r.payments })),
    by_method: byMethod.rows.map((r) => ({ method: r.method, payments: r.payments, amount: (Number(r.paise) / 100).toFixed(2) })),
    bookings_by_status: byStatus.rows,
  });
});

exports.listUsers = asyncHandler(async (req, res) => {
  const { limit, page, offset } = paging(req.query);
  const search = like(req.query.q);
  const where = `($1::text IS NULL OR email ILIKE $1 OR full_name ILIKE $1)`;
  const [rows, total] = await Promise.all([
    query(`SELECT id, full_name, email, phone, country_code, role, is_active, failed_login_count, locked_until, last_login_at, created_at
             FROM app.users WHERE ${where} ORDER BY id DESC LIMIT $2 OFFSET $3`, [search, limit, offset]),
    query(`SELECT count(*)::int AS n FROM app.users WHERE ${where}`, [search]),
  ]);
  res.json({ page, limit, total: total.rows[0].n, items: rows.rows });
});

exports.updateUser = asyncHandler(async (req, res) => {
  const id = req.params.id;
  if (id === req.user.id) throw new HttpError(400, 'You cannot change your own role or status');
  const { role, is_active: isActive } = req.body;
  const { rows } = await query(
    `UPDATE app.users SET role = COALESCE($2, role), is_active = COALESCE($3, is_active), updated_at = now()
      WHERE id = $1 RETURNING id, full_name, email, role, is_active`,
    [id, role || null, isActive === undefined ? null : isActive]
  );
  if (!rows[0]) throw new HttpError(404, 'User not found');
  if (isActive === false || role) await authService.revokeAllSessions(id);
  await audit.log({ actorId: req.user.id, action: 'user.update', entityType: 'user', entityId: id, details: { role, is_active: isActive }, ip: req.ip });
  res.json({ user: rows[0] });
});

exports.createResetLink = asyncHandler(async (req, res) => {
  const exists = await query('SELECT id FROM app.users WHERE id = $1', [req.params.id]);
  if (!exists.rowCount) throw new HttpError(404, 'User not found');
  const reset = await authService.createResetToken(req.params.id);
  await audit.log({ actorId: req.user.id, action: 'user.reset_link', entityType: 'user', entityId: req.params.id, ip: req.ip });
  res.status(201).json({ ...reset, note: 'Share this token with the user once. It works one time only.' });
});

exports.listBookings = asyncHandler(async (req, res) => {
  const { limit, page, offset } = paging(req.query);
  const status = req.query.status || null;
  const where = '($1::text IS NULL OR b.status = $1)';
  const [rows, total] = await Promise.all([
    query(`SELECT b.id, b.pnr, b.status, b.total_amount, b.currency, b.created_at, u.email AS user_email,
                  f.flight_number, ao.code AS origin_code, ad.code AS destination_code, f.departure_time
             FROM app.bookings b
             JOIN app.users u ON u.id = b.user_id
             JOIN flightdata.flights f ON f.id = b.flight_id
             JOIN flightdata.airports ao ON ao.id = f.origin_id
             JOIN flightdata.airports ad ON ad.id = f.destination_id
            WHERE ${where} ORDER BY b.id DESC LIMIT $2 OFFSET $3`, [status, limit, offset]),
    query(`SELECT count(*)::int AS n FROM app.bookings b WHERE ${where}`, [status]),
  ]);
  res.json({ page, limit, total: total.rows[0].n, items: rows.rows });
});

exports.cancelBooking = asyncHandler(async (req, res) => {
  const result = await bookingService.cancelBooking(req.params.id, { isAdmin: true });
  await audit.log({ actorId: req.user.id, action: 'booking.admin_cancel', entityType: 'booking', entityId: req.params.id, details: { result: result.status }, ip: req.ip });
  res.json(result);
});

exports.listPayments = asyncHandler(async (req, res) => {
  const { limit, page, offset } = paging(req.query);
  const status = req.query.status || null;
  const method = req.query.method || null;
  const where = '($1::text IS NULL OR p.status = $1) AND ($2::text IS NULL OR p.method = $2)';
  const [rows, total] = await Promise.all([
    query(`SELECT p.id, p.booking_id, p.gateway_order_id, p.method, p.option_code, p.card_network, p.card_last4,
                  p.upi_vpa_masked, p.amount_paise, p.currency, p.status, p.failure_reason, p.created_at, p.paid_at
             FROM app.payments p WHERE ${where} ORDER BY p.id DESC LIMIT $3 OFFSET $4`, [status, method, limit, offset]),
    query(`SELECT count(*)::int AS n FROM app.payments p WHERE ${where}`, [status, method]),
  ]);
  res.json({ page, limit, total: total.rows[0].n, items: rows.rows });
});

exports.listFlights = asyncHandler(async (req, res) => {
  const { limit, page, offset } = paging(req.query);
  const search = like(req.query.q);
  const where = `($1::text IS NULL OR f.flight_number ILIKE $1 OR ao.code ILIKE $1 OR ad.code ILIKE $1)`;
  const [rows, total] = await Promise.all([
    query(`SELECT f.id, f.flight_number, ao.code AS origin_code, ad.code AS destination_code, f.departure_time,
                  f.current_price, f.available_seats, f.total_seats, f.is_active
             FROM flightdata.flights f
             JOIN flightdata.airports ao ON ao.id = f.origin_id
             JOIN flightdata.airports ad ON ad.id = f.destination_id
            WHERE ${where} ORDER BY f.departure_time DESC LIMIT $2 OFFSET $3`, [search, limit, offset]),
    query(`SELECT count(*)::int AS n FROM flightdata.flights f
             JOIN flightdata.airports ao ON ao.id = f.origin_id
             JOIN flightdata.airports ad ON ad.id = f.destination_id WHERE ${where}`, [search]),
  ]);
  res.json({ page, limit, total: total.rows[0].n, items: rows.rows });
});

exports.setFlightActive = asyncHandler(async (req, res) => {
  const { rows } = await query(
    'UPDATE flightdata.flights SET is_active = $2 WHERE id = $1 RETURNING id, flight_number, is_active',
    [req.params.id, req.body.is_active]
  );
  if (!rows[0]) throw new HttpError(404, 'Flight not found');
  await audit.log({ actorId: req.user.id, action: 'flight.set_active', entityType: 'flight', entityId: req.params.id, details: { is_active: req.body.is_active }, ip: req.ip });
  res.json({ flight: rows[0] });
});

exports.auditLogs = asyncHandler(async (req, res) => {
  const { limit, page, offset } = paging(req.query);
  const [rows, total] = await Promise.all([
    query(`SELECT a.id, a.action, a.entity_type, a.entity_id, a.details, a.ip_address, a.created_at, u.email AS actor_email
             FROM app.audit_logs a LEFT JOIN app.users u ON u.id = a.actor_user_id
            ORDER BY a.id DESC LIMIT $1 OFFSET $2`, [limit, offset]),
    query('SELECT count(*)::int AS n FROM app.audit_logs'),
  ]);
  res.json({ page, limit, total: total.rows[0].n, items: rows.rows });
});