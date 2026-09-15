const { config } = require('../config');
const levels = { debug: 10, info: 20, warn: 30, error: 40 };
function redact(value) {
  return String(value).replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[DATABASE_URL]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]');
}
function log(message, fields = {}, level = 'info') {
  if ((levels[level] || 20) < (levels[config.logLevel] || 20)) return;
  const safe = {};
  for (const [key, value] of Object.entries(fields)) {
    safe[key] = /password|secret|token|databaseUrl/i.test(key) ? '[REDACTED]' :
      typeof value === 'string' ? redact(value) : value;
  }
  console.log(JSON.stringify({ timestamp: new Date().toISOString(), level, process: process.title,
    pid: process.pid, ...safe, message: redact(message) }));
}
module.exports = { log, redact };
