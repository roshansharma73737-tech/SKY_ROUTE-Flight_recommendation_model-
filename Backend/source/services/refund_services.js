const crypto = require('crypto');
const { HttpError } = require('../middleware/error_handler');

/**
 * Refunds a paid booking in full. Runs inside the caller's transaction.
 * The internal gateway processes refunds immediately.
 */
async function refundFull(client, payment, bookingId, reason) {
  if (!payment || payment.status !== 'PAID') throw new HttpError(409, 'There is no paid payment to refund');

  const gatewayRefundId = `rfnd_${crypto.randomBytes(9).toString('hex')}`;
  const { rows } = await client.query(
    `INSERT INTO app.refunds (payment_id, booking_id, gateway_refund_id, amount_paise, reason, status, processed_at)
     VALUES ($1, $2, $3, $4, $5, 'PROCESSED', now()) RETURNING id, gateway_refund_id, amount_paise, status`,
    [payment.id, bookingId, gatewayRefundId, payment.amount_paise, reason]
  );
  await client.query(`UPDATE app.payments SET status = 'REFUNDED' WHERE id = $1`, [payment.id]);
  await client.query(`UPDATE app.bookings SET status = 'REFUNDED' WHERE id = $1`, [bookingId]);
  return rows[0];
}

module.exports = { refundFull };