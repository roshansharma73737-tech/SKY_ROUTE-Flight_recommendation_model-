const { query, withTransaction } = require('../configure/db');
const { bookingHoldMinutes } = require('../configure/env');
const { HttpError } = require('../middleware/error_handler');
const { generatePnr } = require('../untils/pnr');
const offerService = require('./offer_service');
const refundService = require('./refund_services');
const ticketService = require('./ticket_service');

const toPaise = (value) => Math.round(Number(value) * 100);
const fromPaise = (paise) => (paise / 100).toFixed(2);

const BOOKING_CLOSES_BEFORE_MS = 60 * 60 * 1000;  // no new bookings in the last hour
const CANCEL_CLOSES_BEFORE_MS = 2 * 60 * 60 * 1000; // passengers cannot cancel in the last 2 hours
const INFANT_FARE_PERCENT = 10;

const passengerType = (age) => (age < 2 ? 'infant' : age < 12 ? 'child' : 'adult');

const FLIGHT_COLUMNS = `f.flight_number, f.departure_time, f.arrival_time, f.duration_minutes, f.cabin_class,
  al.name AS airline_name, al.code AS airline_code,
  ao.code AS origin_code, ao.city AS origin_city,
  ad.code AS destination_code, ad.city AS destination_city`;

const FLIGHT_JOINS = `JOIN flightdata.flights f ON f.id = b.flight_id
  JOIN flightdata.airlines al ON al.id = f.airline_id
  JOIN flightdata.airports ao ON ao.id = f.origin_id
  JOIN flightdata.airports ad ON ad.id = f.destination_id`;

// Step 1 of a purchase: hold seats for a few minutes and create a PENDING booking
async function createBooking(user, { flight_id: flightId, passengers, offer_code: offerCode }) {
  const bookingId = await withTransaction(async (client) => {
    const flightRes = await client.query('SELECT * FROM flightdata.flights WHERE id = $1 FOR UPDATE', [flightId]);
    const flight = flightRes.rows[0];
    if (!flight || !flight.is_active) throw new HttpError(404, 'Flight not found');
    if (new Date(flight.departure_time).getTime() - Date.now() < BOOKING_CLOSES_BEFORE_MS) {
      throw new HttpError(409, 'Booking has closed for this flight');
    }

    const people = passengers.map((p) => ({ ...p, type: passengerType(p.age) }));
    const adults = people.filter((p) => p.type === 'adult').length;
    const infants = people.filter((p) => p.type === 'infant').length;
    if (adults < 1) throw new HttpError(400, 'At least one adult passenger is required');
    if (infants > adults) throw new HttpError(400, 'Each infant must travel with an adult');
    if (people.some((p) => p.type === 'infant' && p.seat_id)) throw new HttpError(400, 'Infants do not get a separate seat');

    const seated = people.filter((p) => p.type !== 'infant');
    if (flight.available_seats < seated.length) throw new HttpError(409, 'Not enough seats available on this flight');

    // Seats the customer picked
    const requested = seated.filter((p) => p.seat_id).map((p) => p.seat_id);
    if (new Set(requested).size !== requested.length) throw new HttpError(400, 'The same seat was selected twice');
    const chosen = new Map();
    if (requested.length) {
      const res = await client.query(
        `SELECT id, seat_no, extra_price FROM flightdata.seats
          WHERE flight_id = $1 AND id = ANY($2::bigint[]) AND is_available = TRUE FOR UPDATE`,
        [flight.id, requested]
      );
      if (res.rowCount !== requested.length) throw new HttpError(409, 'One or more selected seats are no longer available');
      res.rows.forEach((s) => chosen.set(String(s.id), s));
    }

    // Seats assigned automatically to the rest
    const autoNeeded = seated.filter((p) => !p.seat_id).length;
    let auto = [];
    if (autoNeeded) {
      const res = await client.query(
        `SELECT id, seat_no, extra_price FROM flightdata.seats
          WHERE flight_id = $1 AND is_available = TRUE AND NOT (id = ANY($2::bigint[]))
          ORDER BY id LIMIT $3 FOR UPDATE SKIP LOCKED`,
        [flight.id, requested, autoNeeded]
      );
      if (res.rowCount < autoNeeded) throw new HttpError(409, 'Not enough seats available on this flight');
      auto = res.rows;
    }

    // Prices in paise (whole numbers, so there are no rounding errors)
    const unit = toPaise(flight.current_price);
    let basePaise = 0;
    const rows = people.map((p) => {
      if (p.type === 'infant') {
        const fare = Math.round((unit * INFANT_FARE_PERCENT) / 100);
        basePaise += fare;
        return { ...p, seat: null };
      }
      const seat = p.seat_id ? chosen.get(String(p.seat_id)) : auto.shift();
      basePaise += unit + toPaise(seat.extra_price);
      return { ...p, seat };
    });

    const regionRes = await client.query(
      `SELECT pr.tax_percent, pr.currency FROM app.users u
         JOIN app.payment_regions pr ON pr.region_code = u.country_code WHERE u.id = $1`,
      [user.id]
    );
    const region = regionRes.rows[0];
    if (!region) throw new HttpError(400, 'Your country is not supported for bookings');

    const taxPaise = Math.round((basePaise * Number(region.tax_percent)) / 100);
    let discountPaise = 0;
    let offer = null;
    if (offerCode) {
      const evaluated = await offerService.evaluate(client, offerCode, user.id, basePaise);
      offer = evaluated.offer;
      discountPaise = evaluated.discountPaise;
    }
    discountPaise = Math.max(0, Math.min(discountPaise, basePaise + taxPaise - 100)); // total is never below ₹1
    const totalPaise = basePaise + taxPaise - discountPaise;

    const expiresAt = new Date(Date.now() + bookingHoldMinutes * 60000);
    const bookingRes = await client.query(
      `INSERT INTO app.bookings (user_id, flight_id, base_amount, taxes, discount, total_amount, currency, offer_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [user.id, flight.id, fromPaise(basePaise), fromPaise(taxPaise), fromPaise(discountPaise),
        fromPaise(totalPaise), region.currency.trim(), offer ? offer.id : null, expiresAt]
    );
    const newId = bookingRes.rows[0].id;

    for (const p of rows) {
      await client.query(
        `INSERT INTO app.passengers (booking_id, full_name, age, gender, passenger_type, seat_id, seat_no)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [newId, p.full_name, p.age, p.gender, p.type, p.seat ? p.seat.id : null, p.seat ? p.seat.seat_no : null]
      );
      if (p.seat) {
        await client.query(
          'INSERT INTO app.seat_holds (booking_id, flight_id, seat_id, held_until) VALUES ($1, $2, $3, $4)',
          [newId, flight.id, p.seat.id, expiresAt]
        );
      }
    }

    const seatIds = rows.filter((p) => p.seat).map((p) => p.seat.id);
    await client.query('UPDATE flightdata.seats SET is_available = FALSE WHERE id = ANY($1::bigint[])', [seatIds]);
    await client.query('UPDATE flightdata.flights SET available_seats = available_seats - $2 WHERE id = $1', [flight.id, seatIds.length]);
    return newId;
  });

  return getBooking(user, bookingId);
}

// Puts a booking's seats back on sale (works for pending and confirmed bookings)
async function releaseSeats(client, bookingId) {
  const seats = await client.query(
    `UPDATE flightdata.seats SET is_available = TRUE
      WHERE id IN (SELECT seat_id FROM app.passengers WHERE booking_id = $1 AND seat_id IS NOT NULL)
      RETURNING flight_id`,
    [bookingId]
  );
  if (seats.rowCount) {
    await client.query(
      'UPDATE flightdata.flights SET available_seats = LEAST(total_seats, available_seats + $2) WHERE id = $1',
      [seats.rows[0].flight_id, seats.rowCount]
    );
  }
  await client.query('UPDATE app.seat_holds SET released_at = now() WHERE booking_id = $1 AND released_at IS NULL', [bookingId]);
}

// Called by the payment gateway inside its transaction, after the payment is approved
async function confirmBooking(client, bookingId) {
  const current = await client.query('SELECT * FROM app.bookings WHERE id = $1 FOR UPDATE', [bookingId]);
  const booking = current.rows[0];
  if (!booking || booking.status !== 'PENDING') throw new HttpError(409, 'Booking cannot be confirmed');

  let pnr;
  for (let attempt = 0; attempt < 8 && !pnr; attempt += 1) {
    const candidate = generatePnr();
    const taken = await client.query('SELECT 1 FROM app.bookings WHERE pnr = $1', [candidate]);
    if (!taken.rowCount) pnr = candidate;
  }
  if (!pnr) throw new Error('Could not generate a unique PNR');

  const updated = await client.query(
    `UPDATE app.bookings SET status = 'CONFIRMED', pnr = $2, confirmed_at = now(), expires_at = NULL
      WHERE id = $1 RETURNING *`,
    [bookingId, pnr]
  );
  // The hold ends because the seats are now sold
  await client.query('UPDATE app.seat_holds SET released_at = now() WHERE booking_id = $1 AND released_at IS NULL', [bookingId]);
  if (booking.offer_id) {
    await client.query(
      'INSERT INTO app.offer_redemptions (offer_id, user_id, booking_id) VALUES ($1, $2, $3)',
      [booking.offer_id, booking.user_id, bookingId]
    );
  }
  await ticketService.issueTicket(client, updated.rows[0]);
  return updated.rows[0];
}

// Frees seats of unpaid bookings. Run every minute by jobs/expireBookings.js
async function expireStaleBookings() {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id FROM app.bookings WHERE status = 'PENDING' AND expires_at < now()
        ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED`
    );
    for (const { id } of rows) {
      await releaseSeats(client, id);
      await client.query(`UPDATE app.bookings SET status = 'EXPIRED' WHERE id = $1`, [id]);
      await client.query(
        `UPDATE app.payments SET status = 'FAILED', failure_reason = 'Booking expired'
          WHERE booking_id = $1 AND status IN ('CREATED','PROCESSING')`,
        [id]
      );
    }
    return rows.length;
  });
}

/**
 * Cancels a booking. A confirmed booking is refunded in full.
 * Passengers cannot cancel in the last 2 hours before departure; admins can.
 */
async function cancelBooking(bookingId, { userId = null, isAdmin = false }) {
  return withTransaction(async (client) => {
    const params = [bookingId];
    let where = 'b.id = $1';
    if (!isAdmin) {
      params.push(userId);
      where += ' AND b.user_id = $2';
    }
    const { rows } = await client.query(
      `SELECT b.id, b.status, f.departure_time FROM app.bookings b
         JOIN flightdata.flights f ON f.id = b.flight_id WHERE ${where} FOR UPDATE OF b`,
      params
    );
    const booking = rows[0];
    if (!booking) throw new HttpError(404, 'Booking not found');

    if (booking.status === 'PENDING') {
      await releaseSeats(client, bookingId);
      await client.query(`UPDATE app.bookings SET status = 'CANCELLED', cancelled_at = now(), expires_at = NULL WHERE id = $1`, [bookingId]);
      await client.query(`UPDATE app.payments SET status = 'FAILED', failure_reason = 'Booking cancelled' WHERE booking_id = $1 AND status IN ('CREATED','PROCESSING')`, [bookingId]);
      return { status: 'CANCELLED', refund: null };
    }

    if (booking.status !== 'CONFIRMED') throw new HttpError(409, `A ${booking.status.toLowerCase()} booking cannot be cancelled`);
    if (!isAdmin && new Date(booking.departure_time).getTime() - Date.now() < CANCEL_CLOSES_BEFORE_MS) {
      throw new HttpError(409, 'Cancellation is closed within 2 hours of departure');
    }

    await releaseSeats(client, bookingId);
    await client.query(`UPDATE app.bookings SET cancelled_at = now() WHERE id = $1`, [bookingId]);
    const paymentRes = await client.query(`SELECT * FROM app.payments WHERE booking_id = $1 AND status = 'PAID' ORDER BY id DESC LIMIT 1`, [bookingId]);
    const refund = await refundService.refundFull(client, paymentRes.rows[0], bookingId, isAdmin ? 'Cancelled by admin' : 'Cancelled by passenger');
    return { status: 'REFUNDED', refund };
  });
}

async function getBooking(user, bookingId) {
  const params = [bookingId];
  let where = 'b.id = $1';
  if (user.role !== 'admin') {
    params.push(user.id);
    where += ' AND b.user_id = $2';
  }
  const { rows } = await query(
    `SELECT b.*, ${FLIGHT_COLUMNS} FROM app.bookings b ${FLIGHT_JOINS} WHERE ${where}`,
    params
  );
  if (!rows[0]) throw new HttpError(404, 'Booking not found');

  const [pax, pay, ticket] = await Promise.all([
    query('SELECT full_name, age, gender, passenger_type, seat_no FROM app.passengers WHERE booking_id = $1 ORDER BY id', [bookingId]),
    query(
      `SELECT gateway_order_id, status, method, option_code, card_network, card_last4, upi_vpa_masked, amount_paise, paid_at
         FROM app.payments WHERE booking_id = $1 ORDER BY id DESC LIMIT 1`,
      [bookingId]
    ),
    query('SELECT pnr, is_used, issued_at FROM app.tickets WHERE booking_id = $1', [bookingId]),
  ]);
  return { ...rows[0], passengers: pax.rows, payment: pay.rows[0] || null, ticket: ticket.rows[0] || null };
}

const SCOPES = {
  upcoming: `b.status = 'CONFIRMED' AND f.departure_time > now()`,
  past: `b.status = 'CONFIRMED' AND f.departure_time <= now()`,
  cancelled: `b.status IN ('CANCELLED','REFUNDED')`,
  pending: `b.status = 'PENDING' AND b.expires_at > now()`,
  all: 'TRUE',
};

async function listBookings(userId, scope = 'all') {
  const { rows } = await query(
    `SELECT b.id, b.pnr, b.status, b.total_amount, b.currency, b.created_at, b.expires_at, ${FLIGHT_COLUMNS}
       FROM app.bookings b ${FLIGHT_JOINS}
      WHERE b.user_id = $1 AND ${SCOPES[scope] || SCOPES.all}
      ORDER BY b.created_at DESC LIMIT 50`,
    [userId]
  );
  return rows;
}

module.exports = {
  toPaise, fromPaise, createBooking, confirmBooking, expireStaleBookings,
  cancelBooking, getBooking, listBookings,
};