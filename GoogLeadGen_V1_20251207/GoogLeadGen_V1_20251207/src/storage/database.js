const fs = require('node:fs/promises');
const path = require('node:path');
const { config } = require('../../config');
function connect() {
  if (!config.databaseUrl) throw new Error('DATABASE_URL is required when PostgreSQL is enabled');
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: config.databaseUrl, max: 4,
    connectionTimeoutMillis: 3000, statement_timeout: 15000, idleTimeoutMillis: 10000 });
  pool.on('error', () => require('../logger').log('Idle database connection failed', {}, 'warn'));
  return pool;
}
async function transaction(db, fn) {
  const client = db.connect ? await db.connect() : db;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { if (client !== db) client.release(); }
}
async function migrate(db) {
  return transaction(db, async client => {
    await client.query("SELECT pg_advisory_xact_lock(41001)");
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const dir = path.join(__dirname, 'migrations');
    for (const name of (await fs.readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
      if ((await client.query('SELECT name FROM schema_migrations WHERE name=$1', [name])).rows.length) continue;
      const sql = await fs.readFile(path.join(dir, name), 'utf8');
      if (client.exec) await client.exec(sql); else await client.query(sql);
      await client.query('INSERT INTO schema_migrations(name) VALUES($1)', [name]);
    }
  });
}
module.exports = { connect, transaction, migrate };
