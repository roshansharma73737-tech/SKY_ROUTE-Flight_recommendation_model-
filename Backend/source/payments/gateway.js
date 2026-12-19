const crypto = require('crypto');
const { query, withTransaction } = require('../configure/db');
const { HttpError } = require('../middleware/error_handler');
const regionService = require('./region_service');
const { signPayment, verifyPayment } = require('./signature');
const bookingService = require('../services/booking_service');
const ticketService = require('../services/ticket_service');
const logger = require('../untils/logger');

const providers = {
  upi: require('./provider/upi_provicder'),
  card: require('./provider/card_provider'),
  netbanking: require('./provider/netbanking_provider'),
  wallet: require('./provider/wallet_provider'),
};

const newOrderId = () => `order_${crypto.randomBytes(9).toString('hex')}`;
const newPaymentId = () => `pay_${crypto.randomBytes(9).toString('hex')}`;

const orderView = (payment, booking) => ({
  order_id: payment.gateway_order_id,
  payment_status: payment.status,
  booking_id: Number(payment.booking_id),
  amount_paise: Number(payment.amount_paise),
  amount: (Number(payment.amount_paise) / 100).toFixed(2),
  currency: payment.currency.trim(),
  expires_at: booking.expires_at,
});

// Step 1: create (or reuse) the payment order for a pending booking
async function createOrder(user, bookingId, idempotencyKey) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, status, total_amount, currency, expires_at, (expires_at < now()) AS expired
         FROM app.bookings WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [bookingId, user.id]
    );
    const booking = rows[0];
    if (!booking) throw new HttpError(404, 'Booking not found');
    if (booking.status !== 'PENDING' || booking.expired) {
      throw new HttpError(409, 'This booking can no longer be paid');
    }

    // Double click or page reload: return the order that already exists
    const existing = await client.query(
      `SELECT * FROM app.payments WHERE booking_id = $1 AND status IN ('CREATED','FAILED')
        ORDER BY id DESC LIMIT 1`,
      [bookingId]
    );
    if (existing.rows[0]) return orderView(existing.rows[0], booking);

    const region = await regionService.getUserRegionCode(user.id);
    const amountPaise = bookingService.toPaise(booking.total_amount);
    const inserted = await client.query(
      `INSERT INTO app.payments (booking_id, region_code, gateway_order_id, amount_paise, currency, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [bookingId, region, newOrderId(), amountPaise, booking.currency.trim(), idempotencyKey || null]
    );
    return orderView(inserted.rows[0], booking);
  });
}

// Step 2: the customer submits payment details
async function executePayment(user, input) {
  const outcome = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT p.id, p.status, p.gateway_order_id, p.amount_paise, p.region_code, p.booking_id,
              b.status AS booking_status, (b.expires_at < now()) AS expired
         FROM app.payments p JOIN app.bookings b ON b.id = p.booking_id
        WHERE p.gateway_order_id = $1 AND b.user_id = $2
        FOR UPDATE OF p, b`,
      [input.order_id, user.id]
    );
    const payment = rows[0];
    if (!payment) throw new HttpError(404, 'Payment order not found');

    // Paying twice returns the first result instead of charging again
    if (payment.status === 'PAID') return { paid: true, repeated: true, bookingId: payment.booking_id };
    if (!['CREATED', 'FAILED'].includes(payment.status)) throw new HttpError(409, 'This payment cannot be retried');
    if (payment.booking_status !== 'PENDING' || payment.expired) {
      throw new HttpError(409, 'This booking can no longer be paid');
    }

    // The method must be enabled for the region this order was created in
    const methodRow = await regionService.getMethod(payment.region_code.trim(), input.method);
    if (!methodRow) throw new HttpError(400, 'This payment method is not available in your region');

    const provider = providers[input.method];
    if (input.option_code && !methodRow.options.some((o) => o.code === input.option_code)) {
      throw new HttpError(400, 'Selected payment option is not available');
    }
    if (provider.optionRequired && !input.option_code) {
      throw new HttpError(400, 'Please choose an option for this payment method');
    }

    const result = provider.authorise({ details: input, methodConfig: methodRow.config });
    const gatewayPaymentId = newPaymentId();
    const optionCode = input.option_code || null;

    if (!result.ok) {
      await client.query(
        `UPDATE app.payments SET status = 'FAILED', method_id = $2, method = $3, option_code = $4,
                failure_reason = $5 WHERE id = $1`,
        [payment.id, methodRow.id, input.method, optionCode, result.reason]
      );
      await client.query(
        `INSERT INTO app.payment_events (payment_id, event_type, gateway_event_id, payload, signature_valid)
         VALUES ($1, 'payment.failed', $2, $3, TRUE)`,
        [payment.id, `evt_${gatewayPaymentId}`, JSON.stringify({ order_id: payment.gateway_order_id, reason: result.reason })]
      );
      return { failed: true, reason: result.reason };
    }

    const amountPaise = Number(payment.amount_paise);
    const signature = signPayment(payment.gateway_order_id, gatewayPaymentId, amountPaise);
    const verified = verifyPayment(payment.gateway_order_id, gatewayPaymentId, amountPaise, signature);
    if (!verified) throw new Error('Payment signature verification failed');

    const record = result.record;
    await client.query(
      `UPDATE app.payments
          SET status = 'PAID', gateway_payment_id = $2, method_id = $3, method = $4, option_code = $5,
              upi_vpa_masked = $6, card_network = $7, card_last4 = $8,
              signature_verified = $9, failure_reason = NULL, paid_at = now()
        WHERE id = $1`,
      [payment.id, gatewayPaymentId, methodRow.id, input.method, optionCode,
        record.upi_vpa_masked || null, record.card_network || null, record.card_last4 || null, verified]
    );
    await client.query(
      `INSERT INTO app.payment_events (payment_id, event_type, gateway_event_id, payload, signature_valid)
       VALUES ($1, 'payment.captured', $2, $3, $4)`,
      [payment.id, `evt_${gatewayPaymentId}`,
        JSON.stringify({ order_id: payment.gateway_order_id, payment_id: gatewayPaymentId, amount_paise: amountPaise, method: input.method }),
        verified]
    );

    // Payment and booking confirmation succeed or fail together
    await bookingService.confirmBooking(client, payment.booking_id);
    return { paid: true, bookingId: payment.booking_id };
  });

  if (outcome.failed) return { status: 'FAILED', reason: outcome.reason };

  // PDF and QR files are created after the payment is safely committed
  if (!outcome.repeated) {
    await ticketService.buildArtifacts(outcome.bookingId).catch((err) => {
      logger.error('Ticket file generation failed (will retry on download):', err.message);
    });
  }
  const booking = await bookingService.getBooking(user, outcome.bookingId);
  return {
    status: 'PAID',
    booking: { id: booking.id, status: booking.status, pnr: booking.pnr, total_amount: booking.total_amount },
  };
}

async function getOrderStatus(user, orderId) {
  const { rows } = await query(
    `SELECT p.gateway_order_id, p.status, p.method, p.option_code, p.amount_paise, p.currency,
            p.failure_reason, p.paid_at, b.id AS booking_id, b.status AS booking_status, b.pnr
       FROM app.payments p JOIN app.bookings b ON b.id = p.booking_id
      WHERE p.gateway_order_id = $1 AND b.user_id = $2`,
    [orderId, user.id]
  );
  if (!rows[0]) throw new HttpError(404, 'Payment order not found');
  return rows[0];
}

module.exports = { createOrder, executePayment, getOrderStatus };