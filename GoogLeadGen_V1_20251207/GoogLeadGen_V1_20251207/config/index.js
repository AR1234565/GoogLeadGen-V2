const fs = require('node:fs');
const path = require('node:path');
const envFile = path.resolve(__dirname, '../.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
function boolean(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  if (!['true', 'false'].includes(value)) throw new Error('Feature flags must be true or false');
  return value === 'true';
}
function integer(value, fallback, min = 1) {
  const n = Number(value ?? fallback);
  if (!Number.isSafeInteger(n) || n < min) throw new Error('Invalid numeric configuration');
  return n;
}
const config = Object.freeze({
  postgres: boolean(process.env.ENABLE_POSTGRES),
  databaseUrl: process.env.DATABASE_URL || '',
  headless: boolean(process.env.PLAYWRIGHT_HEADLESS),
  stateDir: path.resolve(process.env.STATE_DIR || path.join(__dirname, '../.state')),
  campaign: process.env.CAMPAIGN_ID || 'legacy',
  batchMaxAttempts: integer(process.env.BATCH_MAX_ATTEMPTS, 3),
  retryMs: integer(process.env.BATCH_RETRY_MS, 60000),
  cacheHours: integer(process.env.EMAIL_CACHE_HOURS, 168, 0),
  logLevel: process.env.LOG_LEVEL || 'info',
});
module.exports = { config, boolean, integer };
