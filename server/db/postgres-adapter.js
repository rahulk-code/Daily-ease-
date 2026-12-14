'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Pool } = require('pg');

const PG_MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations', 'pg');

function convertPlaceholders(sql) {
  let idx = 0;
  let inSingle = false;
  let inDouble = false;
  let out = '';

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === "'" && !inDouble) {
      if (inSingle && next === "'") {
        out += "''";
        i += 1;
        continue;
      }
      inSingle = !inSingle;
      out += ch;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      out += ch;
    } else if (ch === '?' && !inSingle && !inDouble) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function shouldUseSsl(connectionString) {
  if (process.env.DB_SSL === 'true') return true;
  if (process.env.DB_SSL === 'false') return false;
  try {
    const parsed = new URL(connectionString);
    const host = (parsed.hostname || '').toLowerCase();
    const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
    if (sslMode === 'disable') return false;
    if (sslMode === 'require' || sslMode === 'verify-full' || sslMode === 'no-verify') return true;
    // Railway internal private networking & local hosts do not use TLS
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.railway.internal')) {
      return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

function wrapRunner(clientOrPool, isPglite = false) {
  async function rawQuery(sql, params = []) {
    const pgSql = convertPlaceholders(sql);
    return clientOrPool.query(pgSql, params);
  }

  return {
    driver: 'postgres',
    isPglite,
    boolVal(v) {
      return Boolean(v);
    },
    async queryOne(sql, params = []) {
      const res = await rawQuery(sql, params);
      return res.rows[0] || null;
    },
    async queryAll(sql, params = []) {
      const res = await rawQuery(sql, params);
      return res.rows;
    },
    async execute(sql, params = []) {
      const res = await rawQuery(sql, params);
      return { changes: res.rowCount || 0 };
    },
    async insertReturningId(sql, params = []) {
      const finalSql = /\bRETURNING\b/i.test(sql) ? sql : `${sql.trim().replace(/;$/, '')} RETURNING id`;
      const res = await rawQuery(finalSql, params);
      return Number(res.rows[0].id);
    },
    async exec(sql) {
      if (isPglite && typeof clientOrPool.exec === 'function') {
        return clientOrPool.exec(sql);
      }
      return clientOrPool.query(sql);
    },
  };
}

function createPostgresAdapter(options = {}) {
  const isPglite = Boolean(options.pglite);
  const connectionString = options.connectionString || process.env.DATABASE_URL;
  let pool = null;

  if (isPglite) {
    pool = options.pglite;
  } else {
    if (!connectionString) {
      throw new Error('DATABASE_URL is required for PostgreSQL driver.');
    }
    const useSsl = shouldUseSsl(connectionString);
    pool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX) || 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: useSsl
        ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' }
        : false,
    });

    pool.on('error', (err) => {
      console.error(JSON.stringify({
        level: 'error',
        event: 'postgres_pool_error',
        message: err.message,
        ts: new Date().toISOString(),
      }));
    });
  }

  const base = wrapRunner(pool, isPglite);

  async function withTransaction(fn) {
    if (isPglite) {
      if (typeof pool.transaction === 'function') {
        return pool.transaction(async (txClient) => fn(wrapRunner(txClient, true)));
      }
      await base.exec('BEGIN');
      try {
        const res = await fn(base);
        await base.exec('COMMIT');
        return res;
      } catch (err) {
        await base.exec('ROLLBACK');
        throw err;
      }
    }

    const client = await pool.connect();
    const txRunner = wrapRunner(client, false);
    try {
      await client.query('BEGIN');
      const result = await fn(txRunner);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {
        // Ignore rollback errors
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async function runMigrations() {
    await base.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(64) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        checksum VARCHAR(64) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const files = fs.readdirSync(PG_MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const appliedRows = await base.queryAll('SELECT version, checksum FROM schema_migrations ORDER BY version ASC');
    const appliedMap = new Map(appliedRows.map((r) => [r.version, r.checksum]));
    const appliedNow = [];

    for (const file of files) {
      const version = file.split('_')[0];
      const fullPath = path.join(PG_MIGRATIONS_DIR, file);
      const sqlText = fs.readFileSync(fullPath, 'utf8');
      const checksum = crypto.createHash('sha256').update(sqlText).digest('hex');

      if (appliedMap.has(version)) {
        if (appliedMap.get(version) !== checksum) {
          throw new Error(`Checksum mismatch for already-applied migration ${file}. Refusing destructive alteration.`);
        }
        continue;
      }

      await withTransaction(async (tx) => {
        await tx.exec(sqlText);
        await tx.execute(
          'INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, NOW())',
          [version, file, checksum]
        );
      });
      appliedNow.push(file);
    }

    return appliedNow;
  }

  async function syncSequences() {
    const tables = ['users', 'user_preferences', 'user_saved_data', 'backup_snapshots'];
    for (const table of tables) {
      await base.exec(`
        SELECT setval(
          pg_get_serial_sequence('${table}', 'id'),
          COALESCE((SELECT MAX(id) FROM ${table}), 1),
          (SELECT COUNT(*) > 0 FROM ${table})
        );
      `);
    }
  }

  async function ping() {
    await base.queryOne('SELECT 1 AS ok');
    return true;
  }

  async function close() {
    if (isPglite && typeof pool.close === 'function') {
      await pool.close();
    } else if (!isPglite) {
      await pool.end();
    }
  }

  return {
    driver: 'postgres',
    isMemory: isPglite,
    dbPath: isPglite ? ':pglite:' : 'postgres',
    rawPool: pool,
    boolVal: base.boolVal,
    queryOne: base.queryOne,
    queryAll: base.queryAll,
    execute: base.execute,
    insertReturningId: base.insertReturningId,
    withTransaction,
    runMigrations,
    syncSequences,
    ping,
    close,
  };
}

module.exports = {
  createPostgresAdapter,
  convertPlaceholders,
  shouldUseSsl,
};
