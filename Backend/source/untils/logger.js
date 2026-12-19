const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

function threshold() {
  const configured = LEVELS[process.env.LOG_LEVEL];
  if (configured) return configured;
  return process.env.NODE_ENV === 'production' ? LEVELS.info : LEVELS.debug;
}

function write(level, args) {
  if (LEVELS[level] < threshold()) return;
  const prefix = `[${new Date().toISOString()}] ${level.toUpperCase()}`;
  const out = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  out(prefix, ...args);
}

module.exports = {
  debug: (...args) => write('debug', args),
  info: (...args) => write('info', args),
  warn: (...args) => write('warn', args),
  error: (...args) => write('error', args),
};