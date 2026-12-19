const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

const required = [
  'DB_HOST', 'DB_PORT', 'DB_NAME', 'EXPRESS_DB_USER', 'EXPRESS_DB_PASSWORD',
  'JWT_SECRET', 'TICKET_SIGNING_SECRET', 'PAYMENT_SIGNING_SECRET',
  'INTERNAL_API_KEY', 'RECOMMENDER_URL',
];

const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

if (isProd) {
  const problems = [];
  const secretNames = ['JWT_SECRET', 'TICKET_SIGNING_SECRET', 'PAYMENT_SIGNING_SECRET', 'INTERNAL_API_KEY'];

  secretNames.forEach((name) => {
    const value = process.env[name];
    if (value.length < 32) problems.push(`${name} must be at least 32 characters`);
    if (/^change_this/i.test(value)) problems.push(`${name} still contains the placeholder value`);
  });
  if (new Set(secretNames.map((n) => process.env[n])).size !== secretNames.length) {
    problems.push(`${secretNames.join(', ')} must all be different`);
  }
  if (['express_pass', 'password', 'changeme'].includes(process.env.EXPRESS_DB_PASSWORD)) {
    problems.push('EXPRESS_DB_PASSWORD is a default value, set a strong password');
  }
  if (process.env.INITIAL_ADMIN_PASSWORD && process.env.INITIAL_ADMIN_PASSWORD.length < 12) {
    problems.push('INITIAL_ADMIN_PASSWORD must be at least 12 characters');
  }

  if (problems.length > 0) {
    console.error('Refusing to start in production:');
    problems.forEach((p) => console.error(` - ${p}`));
    process.exit(1);
  }
}

module.exports = {
  nodeEnv,
  isProd,
  port: Number(process.env.PORT) || 3000,
  host: process.env.HOST || '0.0.0.0',
  trustProxy: Number(process.env.TRUST_PROXY ?? (isProd ? 1 : 0)),
  db: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.EXPRESS_DB_USER,
    password: process.env.EXPRESS_DB_PASSWORD,
    poolMax: Number(process.env.DB_POOL_MAX) || 10,
    ssl:
      process.env.DB_SSL === 'true'
        ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' }
        : false,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    accessExpires: process.env.ACCESS_TOKEN_EXPIRES || '30m',
    refreshExpiresDays: Number(process.env.REFRESH_TOKEN_EXPIRES_DAYS) || 7,
  },
  ticketSecret: process.env.TICKET_SIGNING_SECRET,
  paymentSecret: process.env.PAYMENT_SIGNING_SECRET,
  bookingHoldMinutes: Number(process.env.BOOKING_HOLD_MINUTES) || 10,
  recommender: {
    url: process.env.RECOMMENDER_URL,
    key: process.env.INTERNAL_API_KEY,
    timeoutMs: Number(process.env.RECOMMENDER_TIMEOUT_MS) || 10000,
  },
  initialAdmin: {
    name: process.env.INITIAL_ADMIN_NAME || 'Administrator',
    email: (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase(),
    password: process.env.INITIAL_ADMIN_PASSWORD || '',
  },
};