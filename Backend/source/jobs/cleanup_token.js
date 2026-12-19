const { query } = require('../configure/db');
const logger = require('../untils/logger');

const INTERVAL_MS = 60 * 60 * 1000;
let timer = null;

// Deletes old login sessions and used or expired password reset tokens
async function run() {
  try {
    const sessions = await query(
      `DELETE FROM app.refresh_tokens
        WHERE expires_at < now() - interval '1 day' OR revoked_at < now() - interval '7 days'`
    );
    const resets = await query(`DELETE FROM app.password_resets WHERE expires_at < now() - interval '1 day'`);
    if (sessions.rowCount || resets.rowCount) {
      logger.info(`Cleanup removed ${sessions.rowCount} session(s) and ${resets.rowCount} reset token(s)`);
    }
  } catch (err) {
    logger.error('cleanupTokens job failed:', err.message);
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