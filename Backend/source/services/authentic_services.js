const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query, withTransaction } = require('../configure/db');
const { jwt: jwtConfig, initialAdmin } = require('../configure/env');
const { HttpError } = require('../middleware/error_handler');
const { sha256 } = require('../untils/hmac');
const logger = require('../untils/logger');

const BCRYPT_ROUNDS = 12;
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const RESET_TOKEN_MINUTES = 30;

let dummyHash = null;
async function getDummyHash() {
  if (!dummyHash) dummyHash = await bcrypt.hash('not-a-real-password', BCRYPT_ROUNDS);
  return dummyHash;
}

const publicUser = (u) => ({
  id: Number(u.id),
  full_name: u.full_name,
  email: u.email,
  phone: u.phone,
  country_code: u.country_code.trim(),
  role: u.role,
  is_email_verified: u.is_email_verified,
  created_at: u.created_at,
});

function signAccessToken(user) {
  return jwt.sign({ role: user.role, cc: user.country_code.trim() }, jwtConfig.secret, {
    subject: String(user.id),
    issuer: 'skyroute',
    expiresIn: jwtConfig.accessExpires,
  });
}

// Refresh tokens are random strings; only their SHA-256 hash is stored
async function issueTokens(user, meta, client) {
  const refreshToken = crypto.randomBytes(48).toString('hex');
  const expiresAt = new Date(Date.now() + jwtConfig.refreshExpiresDays * 86400000);
  const db = client || { query };
  await db.query(
    `INSERT INTO app.refresh_tokens (user_id, token_hash, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, sha256(refreshToken), expiresAt, meta.ip || null, meta.userAgent || null]
  );
  const accessToken = signAccessToken(user);
  const { exp } = jwt.decode(accessToken);
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: 'Bearer',
    expires_in: exp - Math.floor(Date.now() / 1000),
  };
}

async function register({ full_name, email, phone, password, country_code }) {
  const region = await query('SELECT 1 FROM app.payment_regions WHERE region_code = $1 AND is_enabled', [country_code]);
  if (!region.rowCount) throw new HttpError(400, 'Selected country is not supported');

  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    const { rows } = await query(
      `INSERT INTO app.users (full_name, email, phone, country_code, password_hash)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [full_name, email, phone || null, country_code, hash]
    );
    return publicUser(rows[0]);
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'An account with this email already exists');
    throw err;
  }
}

async function login({ email, password }, meta) {
  const record = (userId, success, reason) =>
    query(
      `INSERT INTO app.login_history (user_id, email_attempted, success, failure_reason, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, email, success, reason, meta.ip || null, meta.userAgent || null]
    ).catch((err) => logger.error('login_history write failed:', err.message));

  const { rows } = await query('SELECT * FROM app.users WHERE email = $1', [email]);
  const user = rows[0];

  if (!user) {
    // Same work and same message as a wrong password, so accounts cannot be discovered
    await bcrypt.compare(password, await getDummyHash());
    await record(null, false, 'unknown_email');
    throw new HttpError(401, 'Invalid email or password');
  }

  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    await record(user.id, false, 'locked');
    throw new HttpError(423, 'Too many failed attempts. This account is locked for a while, please try again later.');
  }

  const passwordOk = await bcrypt.compare(password, user.password_hash);
  if (!passwordOk) {
    await query(
      `UPDATE app.users
          SET failed_login_count = CASE WHEN failed_login_count + 1 >= $2 THEN 0 ELSE failed_login_count + 1 END,
              locked_until = CASE WHEN failed_login_count + 1 >= $2
                                  THEN now() + make_interval(mins => $3) ELSE locked_until END,
              updated_at = now()
        WHERE id = $1`,
      [user.id, MAX_FAILED_LOGINS, LOCK_MINUTES]
    );
    await record(user.id, false, 'wrong_password');
    throw new HttpError(401, 'Invalid email or password');
  }

  if (!user.is_active) {
    await record(user.id, false, 'inactive');
    throw new HttpError(403, 'This account has been disabled');
  }

  await query(
    'UPDATE app.users SET failed_login_count = 0, locked_until = NULL, last_login_at = now() WHERE id = $1',
    [user.id]
  );
  await record(user.id, true, null);
  const tokens = await issueTokens(user, meta);
  return { user: publicUser(user), ...tokens };
}

// Each refresh token works once. Reusing an old one revokes every session of that user.
async function refresh(token, meta) {
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM app.refresh_tokens WHERE token_hash = $1 FOR UPDATE',
      [sha256(token)]
    );
    const stored = rows[0];
    if (!stored) return { error: 'Invalid refresh token' };

    if (stored.revoked_at) {
      await client.query('UPDATE app.refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [stored.user_id]);
      return { error: 'Session is no longer valid, please log in again' };
    }
    if (new Date(stored.expires_at) < new Date()) return { error: 'Session expired, please log in again' };

    const userRes = await client.query('SELECT * FROM app.users WHERE id = $1', [stored.user_id]);
    const user = userRes.rows[0];
    if (!user || !user.is_active) return { error: 'Account is not available' };

    await client.query('UPDATE app.refresh_tokens SET revoked_at = now() WHERE id = $1', [stored.id]);
    const tokens = await issueTokens(user, meta, client);
    return { user: publicUser(user), ...tokens };
  });

  if (result.error) throw new HttpError(401, result.error);
  return result;
}

async function logout(token) {
  await query(
    'UPDATE app.refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
    [sha256(token)]
  );
}

const revokeAllSessions = (userId) =>
  query('UPDATE app.refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);

async function changePassword(userId, currentPassword, newPassword) {
  const { rows } = await query('SELECT password_hash FROM app.users WHERE id = $1', [userId]);
  if (!rows[0]) throw new HttpError(404, 'User not found');
  if (!(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
    throw new HttpError(400, 'Current password is incorrect');
  }
  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await query('UPDATE app.users SET password_hash = $2, updated_at = now() WHERE id = $1', [userId, hash]);
  await revokeAllSessions(userId);
}

// An admin creates a one-time link for a user who forgot the password (no email service is used)
async function createResetToken(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await withTransaction(async (client) => {
    await client.query('UPDATE app.password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]);
    await client.query(
      'INSERT INTO app.password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [userId, sha256(token), new Date(Date.now() + RESET_TOKEN_MINUTES * 60000)]
    );
  });
  return { token, expires_in_minutes: RESET_TOKEN_MINUTES };
}

async function resetPassword(token, newPassword) {
  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  const done = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, user_id FROM app.password_resets
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() FOR UPDATE`,
      [sha256(token)]
    );
    if (!rows[0]) return false;
    await client.query('UPDATE app.password_resets SET used_at = now() WHERE id = $1', [rows[0].id]);
    await client.query(
      `UPDATE app.users SET password_hash = $2, failed_login_count = 0, locked_until = NULL, updated_at = now()
        WHERE id = $1`,
      [rows[0].user_id, hash]
    );
    await client.query('UPDATE app.refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [rows[0].user_id]);
    return true;
  });
  if (!done) throw new HttpError(400, 'This reset link is invalid or has expired');
}

// Creates the first admin from INITIAL_ADMIN_* settings (only if that email does not exist yet)
async function bootstrapAdmin() {
  if (!initialAdmin.email || !initialAdmin.password) return;
  const exists = await query('SELECT 1 FROM app.users WHERE email = $1', [initialAdmin.email]);
  if (exists.rowCount) return;
  const hash = await bcrypt.hash(initialAdmin.password, BCRYPT_ROUNDS);
  await query(
    `INSERT INTO app.users (full_name, email, password_hash, role, is_email_verified)
     VALUES ($1, $2, $3, 'admin', TRUE)`,
    [initialAdmin.name, initialAdmin.email, hash]
  );
  logger.info(`Initial admin account created for ${initialAdmin.email}. Remove INITIAL_ADMIN_PASSWORD from .env now.`);
}

module.exports = {
  publicUser, register, login, refresh, logout, revokeAllSessions,
  changePassword, createResetToken, resetPassword, bootstrapAdmin,
};