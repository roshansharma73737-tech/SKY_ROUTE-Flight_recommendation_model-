const fs = require('fs');
const path = require('path');
const { query } = require('../configure/db');
const { ticketSecret } = require('../configure/env');
const { HttpError } = require('../middleware/error_handler');
const { signToken, verifyToken } = require('../untils/hmac');
const qrService = require('./qr_services');
const pdfService = require('./pdf_services');

const STORAGE = path.join(__dirname, '../../storage');
const TICKET_DIR = path.join(STORAGE, 'tickets');
fs.mkdirSync(TICKET_DIR, { recursive: true });
fs.mkdirSync(path.join(STORAGE, 'qr'), { recursive: true });

// Inside the payment transaction: creates the ticket row with a signed QR token
async function issueTicket(client, booking) {
  const token = signToken(
    { v: 1, pnr: booking.pnr, bid: String(booking.id), iat: Math.floor(Date.now() / 1000) },
    ticketSecret
  );
  const { rows } = await client.query(
    'INSERT INTO app.tickets (booking_id, pnr, qr_token) VALUES ($1, $2, $3) RETURNING *',
    [booking.id, booking.pnr, token]
  );
  return rows[0];
}

async function getTicketData(bookingId) {
  const { rows } = await query(
    `SELECT b.id AS booking_id, b.user_id, b.pnr, b.status, b.total_amount, b.currency, b.confirmed_at,
            t.id AS ticket_id, t.qr_token, t.is_used, t.pdf_path,
            f.flight_number, f.departure_time, f.arrival_time, f.duration_minutes, f.cabin_class,
            al.name AS airline_name,
            ao.code AS origin_code, ao.city AS origin_city, ao.name AS origin_airport,
            ad.code AS dest_code, ad.city AS dest_city, ad.name AS dest_airport,
            u.full_name AS booked_by
       FROM app.bookings b
       JOIN app.tickets t ON t.booking_id = b.id
       JOIN flightdata.flights f ON f.id = b.flight_id
       JOIN flightdata.airlines al ON al.id = f.airline_id
       JOIN flightdata.airports ao ON ao.id = f.origin_id
       JOIN flightdata.airports ad ON ad.id = f.destination_id
       JOIN app.users u ON u.id = b.user_id
      WHERE b.id = $1`,
    [bookingId]
  );
  if (!rows[0]) return null;
  const pax = await query(
    'SELECT full_name, age, gender, passenger_type, seat_no FROM app.passengers WHERE booking_id = $1 ORDER BY id',
    [bookingId]
  );
  return { ...rows[0], passengers: pax.rows };
}

// Only the ticket owner or an admin may open a ticket
async function loadForUser(user, bookingId) {
  const data = await getTicketData(bookingId);
  if (!data || (user.role !== 'admin' && Number(data.user_id) !== user.id)) throw new HttpError(404, 'Ticket not found');
  if (data.status !== 'CONFIRMED') throw new HttpError(409, `This booking is ${data.status.toLowerCase()}, so there is no valid ticket`);
  return data;
}

async function buildArtifacts(bookingId) {
  const data = await getTicketData(bookingId);
  if (!data) throw new HttpError(404, 'Ticket not found');
  await qrService.saveQrFile(data.qr_token, data.pnr);
  const filePath = path.join(TICKET_DIR, `${data.pnr}.pdf`);
  await pdfService.generateTicketPdf(data, await qrService.toPngBuffer(data.qr_token), filePath);
  await query('UPDATE app.tickets SET pdf_path = $2 WHERE id = $1', [data.ticket_id, `tickets/${data.pnr}.pdf`]);
  return filePath;
}

// Returns the PDF path, creating the file first if it is missing
async function ensurePdf(data) {
  const filePath = path.join(TICKET_DIR, `${data.pnr}.pdf`);
  if (!fs.existsSync(filePath)) await buildArtifacts(data.booking_id);
  return filePath;
}

/**
 * Checks a QR token. result: VALID, INVALID or ALREADY_USED.
 * Does not change anything; the gate scan below marks the ticket as used.
 */
async function check(token) {
  const payload = verifyToken(token, ticketSecret);
  if (!payload || !payload.bid) return { result: 'INVALID', reason: 'Signature check failed' };

  const data = await getTicketData(payload.bid);
  if (!data || data.pnr !== payload.pnr || data.qr_token !== token) return { result: 'INVALID', reason: 'Ticket not found' };
  if (data.status !== 'CONFIRMED') return { result: 'INVALID', reason: `Booking is ${data.status.toLowerCase()}`, data };
  if (data.is_used) return { result: 'ALREADY_USED', reason: 'Ticket has already been scanned', data };
  return { result: 'VALID', reason: null, data };
}

const summary = (data) => data && {
  pnr: data.pnr,
  flight_number: data.flight_number,
  airline: data.airline_name,
  route: `${data.origin_code} → ${data.dest_code}`,
  departure_time: data.departure_time,
  passengers: data.passengers ? data.passengers.length : undefined,
};

// Public authenticity check (read-only, shows no personal details)
async function verifyPublic(token) {
  const { result, reason, data } = await check(token);
  return { valid: result === 'VALID', result, reason, ticket: result === 'INVALID' ? null : summary(data) };
}

// Gate staff scan: the first valid scan marks the ticket as used
async function scan(token, staffId) {
  const { result, reason, data } = await check(token);
  let finalResult = result;

  if (result === 'VALID') {
    const marked = await query('UPDATE app.tickets SET is_used = TRUE WHERE id = $1 AND is_used = FALSE RETURNING id', [data.ticket_id]);
    if (!marked.rowCount) finalResult = 'ALREADY_USED';
  }
  await query(
    'INSERT INTO app.ticket_scans (ticket_id, scanned_by, result) VALUES ($1, $2, $3)',
    [data ? data.ticket_id : null, staffId, finalResult]
  );
  const passengers = data && data.passengers ? data.passengers.map((p) => ({ name: p.full_name, seat: p.seat_no })) : [];
  return {
    valid: finalResult === 'VALID',
    result: finalResult,
    reason: finalResult === 'ALREADY_USED' && !reason ? 'Ticket has already been scanned' : reason,
    ticket: finalResult === 'INVALID' ? null : { ...summary(data), passengers },
  };
}

module.exports = { issueTicket, getTicketData, loadForUser, buildArtifacts, ensurePdf, verifyPublic, scan };