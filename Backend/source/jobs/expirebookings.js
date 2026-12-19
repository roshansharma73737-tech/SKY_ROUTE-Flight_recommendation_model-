const bookingService = require('../services/booking_service');
const logger = require('../untils/logger');

const INTERVAL_MS = 60 * 1000;
let timer = null;
let running = false;

// Releases seats held by bookings that were not paid within the hold time
async function run() {
  if (running) return;
  running = true;
  try {
    const count = await bookingService.expireStaleBookings();
    if (count) logger.info(`Expired ${count} unpaid booking(s) and released their seats`);
  } catch (err) {
    logger.error('expireBookings job failed:', err.message);
  } finally {
    running = false;
  }
}

function start() {
  if (timer) return;
  run();
  timer = setInterval(run, INTERVAL_MS);
  timer.unref();
}

function stop() {
  clearInterval(timer);
  timer = null;
}

module.exports = { start, stop };