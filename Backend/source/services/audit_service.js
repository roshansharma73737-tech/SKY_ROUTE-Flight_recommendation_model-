const { query } = require('../configure/db');
const logger = require('../untils/logger');

// Best effort: a failed audit write must never break the action being audited
async function log({ actorId = null, action, entityType = null, entityId = null, details = null, ip = null }) {
  try {
    await query(
      `INSERT INTO app.audit_logs (actor_user_id, action, entity_type, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [actorId, action, entityType, entityId === null ? null : String(entityId),
        details ? JSON.stringify(details) : null, ip]
    );
  } catch (err) {
    logger.error('Audit log write failed:', err.message);
  }
}

module.exports = { log };