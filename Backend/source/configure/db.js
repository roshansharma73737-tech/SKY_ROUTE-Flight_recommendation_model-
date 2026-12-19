const { Pool, types } = require('pg');
const { db } = require('./env');
const logger = require('../untils/logger');

const pool = new Pool({
  host: db.host,
  port: db.port,
  database: db.database,
  user: db.user,
  password: db.password,
  ssl: db.ssl,
  max: db.poolMax,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  application_name: 'skyroute-express',
  // Short table names resolve to app first, then flightdata.
  // Any single query longer than 15 seconds is cancelled.
  options: '-c search_path=app,flightdata -c statement_timeout=15000',
});

// Return DATE columns as plain text ("1990-03-05"). Otherwise pg builds a JavaScript Date in the
// server's timezone, and the date can shift by one day when it is sent as JSON.
types.setTypeParser(1082, (value) => value);

pool.on('error', (err) => {
  logger.error('Unexpected PostgreSQL pool error:', err.message);
});

const query = (text, params) => pool.query(text, params);

async function checkConnection() {
  const { rows } = await pool.query(
    'SELECT current_user AS db_user, current_database() AS db_name'
  );
  return rows[0];
}

// Runs several queries as one all-or-nothing unit (bookings, payments, refunds)
async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, checkConnection, withTransaction };