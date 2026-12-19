const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');

const { isProd, trustProxy } = require('./configure/env');
const { query } = require('./configure/db');
const logger = require('./untils/logger');
const errorHandler = require('./middleware/error_handler');
const { generalLimiter } = require('./middleware/rateLimit');

const app = express();

// Behind Nginx: use the real client IP (needed for rate limiting and login lockout)
if (trustProxy > 0) app.set('trust proxy', trustProxy);

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      // Only force HTTPS upgrades in production (local development runs on plain http)
      directives: { 'upgrade-insecure-requests': isProd ? [] : null },
    },
  })
);
app.use(compression());
app.use(morgan(isProd ? 'combined' : 'dev'));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

// Health checks come before the rate limiter so monitoring is never blocked
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.get('/api/health/ready', async (req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ready' });
  } catch (err) {
    logger.error('Readiness check failed:', err.message);
    res.status(503).json({ status: 'unavailable' });
  }
});

app.use('/api', generalLimiter);

app.use('/api/auth', require('./routes/authentic_routes'));
app.use('/api/users', require('./routes/user_routes'));
app.use('/api/flights', require('./routes/flight.routes'));
app.use('/api/recommend', require('./routes/recommended_routes'));
app.use('/api/bookings', require('./routes/booking_routes'));
app.use('/api/payments', require('./routes/payment_routes'));
app.use('/api/tickets', require('./routes/tickets_routes'));
app.use('/api/offers', require('./routes/offer_routes'));
app.use('/api/assistant', require('./routes/assistant_routes'));
app.use('/api/admin', require('./routes/admin_routes'));

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

// ---- Frontend (plain HTML/CSS/JS) ----
const frontendDir = path.join(__dirname, '../../frontend');
app.use(
  express.static(frontendDir, {
    maxAge: isProd ? '1d' : 0,
    setHeaders: (res, filePath) => {
      // HTML pages are always re-checked so updates show immediately
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  })
);

app.use((req, res) => {
  res.status(404).sendFile(path.join(frontendDir, '404.html'), (err) => {
    if (err) res.status(404).send('Page not found');
  });
});

app.use(errorHandler);

module.exports = app;