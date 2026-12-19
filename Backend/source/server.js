const { port, host, nodeEnv } = require('./configure/env');
const { pool, checkConnection } = require('./configure/db');
const logger = require('./untils/logger');
const authService = require('./services/authentic_services');
const expireBookings = require('./jobs/expirebookings');
const cleanupTokens = require('./jobs/cleanup_token');
const app = require('./app');

let server;
let shuttingDown = false;

async function shutdown(reason, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Shutting down (${reason})...`);

  // Force exit if connections do not close within 10 seconds
  const force = setTimeout(() => process.exit(1), 10000);
  force.unref();

  try {
    expireBookings.stop();
    cleanupTokens.stop();
    if (server) await new Promise((resolve) => server.close(resolve));
    await pool.end();
  } catch (err) {
    logger.error('Error during shutdown:', err.message);
    exitCode = 1;
  }
  process.exit(exitCode);
}

async function start() {
  try {
    const info = await checkConnection();
    logger.info(`PostgreSQL connected: database=${info.db_name}, user=${info.db_user}`);
    await authService.bootstrapAdmin();
  } catch (err) {
    logger.error('Startup failed:', err.message);
    process.exit(1);
  }

  server = app.listen(port, host, () => {
    logger.info(`SkyRoute (${nodeEnv}) listening on ${host}:${port}`);
  });

  // Longer than Nginx's keep-alive so Nginx never reuses a closed connection
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  // Background jobs. PM2 runs a single instance, so each job runs once.
  expireBookings.start();
  cleanupTokens.start();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection:', reason);
  shutdown('unhandledRejection', 1);
});
process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception:', err);
  shutdown('uncaughtException', 1);
});

start();