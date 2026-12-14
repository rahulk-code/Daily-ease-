'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Pool } = require('pg');

const PG_MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations', 'pg');

const TRANSIENT_PG_CODES = new Set([
  '57P01', // admin_shutdown (Neon compute scaled to zero)
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  '08000', // connection_exception
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
]);

function isTransientPgError(err) {
  if (!err) return false;
  if (TRANSIENT_PG_CODES.has(err.code)) return true;
  const msg = String(err.message || '');
  return (
    msg.includes('Connection terminated') ||
    msg.includes('connection timeout') ||
    msg.includes('Client has encountered a connection error') ||
    msg.includes('terminating connection due to administrator command')
  );
}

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
    if (sslMode === 'require' || sslMode === 'verify-full' || sslMode === 'verify-ca' || sslMode === 'no-verify') {
      return true;
    }
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.railway.internal')) {
      return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

function buildPoolConfig(connectionString) {
  const useSsl = shouldUseSsl(connectionString);
  let parsedUrl = null;
  let cleanConnectionString = connectionString;
  let hostname = '';

  try {
    parsedUrl = new URL(connectionString);
    hostname = (parsedUrl.hostname || '').toLowerCase();
    // Strip sslmode / channel_binding so explicit `ssl` options control TLS without pg v8 deprecation warnings
    const clean = new URL(connectionString);
    clean.searchParams.delete('sslmode');
    clean.searchParams.delete('uselibpqcompat');
    cleanConnectionString = clean.toString();
  } catch (_) {
    cleanConnectionString = connectionString;
  }

  let sslConfig = false;
  if (useSsl) {
    // Neon public endpoints serve CA-trusted certificates (verify-full safe); override via DB_SSL_REJECT_UNAUTHORIZED
    const defaultVerify = hostname.endsWith('.neon.tech');
    const rejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED !== undefined
      ? process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true'
      : defaultVerify;
    sslConfig = { rejectUnauthorized };
  }

  return {
    connectionString: cleanConnectionString,
    max: Number(process.env.PG_POOL_MAX) || 5,
    idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS) || 20000,
    connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS) || 20000,
    allowExitOnIdle: true,
    ssl: sslConfig,
  };
}

function wrapRunner(clientOrPool, isPglite = false, allowRetry = true) {
  async function rawQuery(sql, params = []) {
    const pgSql = convertPlaceholders(sql);
    try {
      return await clientOrPool.query(pgSql, params);
    } catch (err) {
      // Retry once transparently if Neon free compute scaled to zero and severed an idle socket
      if (allowRetry && !isPglite && isTransientPgError(err)) {
        return clientOrPool.query(pgSql, params);
      }
      throw err;
    }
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
    pool = new Pool(buildPoolConfig(connectionString));

    pool.on('error', (err) => {
      console.error(JSON.stringify({
        level: 'error',
        event: 'postgres_pool_error',
        message: err.message,
        ts: new Date().toISOString(),
      }));
    });
  }

  const base = wrapRunner(pool, isPglite, true);

  async function withTransaction(fn) {
    if (isPglite) {
      if (typeof pool.transaction === 'function') {
        return pool.transaction(async (txClient) => fn(wrapRunner(txClient, true, false)));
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
    const txRunner = wrapRunner(client, false, false);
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
  buildPoolConfig,
  isTransientPgError,
  wrapRunner,
};
