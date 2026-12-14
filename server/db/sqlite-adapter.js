'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_DB_DIR = path.join(__dirname, '..', '..', 'data');
const DEFAULT_DB_PATH = path.join(DEFAULT_DB_DIR, 'ops_platform.db');

function normalizeParams(params = []) {
  return params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p));
}

function createSqliteAdapter(dbPath) {
  const targetPath = dbPath || process.env.OPS_DB_PATH || DEFAULT_DB_PATH;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (targetPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  function makeRunner() {
    return {
      driver: 'sqlite',
      boolVal(v) {
        return v ? 1 : 0;
      },
      async queryOne(sql, params = []) {
        return db.prepare(sql).get(...normalizeParams(params)) || null;
      },
      async queryAll(sql, params = []) {
        return db.prepare(sql).all(...normalizeParams(params));
      },
      async execute(sql, params = []) {
        const info = db.prepare(sql).run(...normalizeParams(params));
        return { changes: Number(info.changes || 0) };
      },
      async insertReturningId(sql, params = []) {
        const cleanSql = sql.trim().replace(/\s+RETURNING\s+id\s*;?$/i, '');
        const info = db.prepare(cleanSql).run(...normalizeParams(params));
        return Number(info.lastInsertRowid);
      },
    };
  }

  const runner = makeRunner();

  async function runMigrations() {
    db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        email TEXT,
        role TEXT NOT NULL DEFAULT 'User' CHECK(role IN ('Admin', 'User')),
        is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
        must_change_password INTEGER NOT NULL DEFAULT 0 CHECK(must_change_password IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_login TEXT
      );

      CREATE TABLE IF NOT EXISTS user_preferences (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        theme_preference TEXT NOT NULL DEFAULT 'light-beige',
        dashboard_preferences TEXT NOT NULL DEFAULT '{}',
        other_user_settings TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_saved_data (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        module_name TEXT NOT NULL,
        data_title TEXT NOT NULL DEFAULT 'default',
        saved_content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(user_id, module_name, data_title)
      );

      CREATE INDEX IF NOT EXISTS idx_user_saved_data_user_module
        ON user_saved_data(user_id, module_name);

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        csrf_token TEXT NOT NULL,
        remember_me INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS login_attempts (
        key TEXT PRIMARY KEY,
        attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS backup_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        backup_type TEXT NOT NULL DEFAULT 'scheduled',
        filename TEXT NOT NULL,
        row_counts TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        checksum_sha256 TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'completed',
        error_message TEXT,
        created_by TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_backup_snapshots_created_at
        ON backup_snapshots(created_at DESC);
    `);

    const userCols = db.prepare('PRAGMA table_info(users)').all();
    if (!userCols.some((c) => c.name === 'must_change_password')) {
      db.exec('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0 CHECK(must_change_password IN (0, 1));');
    }

    return [];
  }

  async function withTransaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(runner);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch (_) {
        // Ignore rollback errors
      }
      throw err;
    }
  }

  function backupFileSync() {
    if (targetPath === ':memory:') {
      throw new Error('Cannot create physical SQLite file backup for :memory: database.');
    }
    const backupDir = path.join(path.dirname(targetPath), 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(backupDir, `ops_platform_backup_${stamp}.db`);
    const escaped = backupFile.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
    return backupFile;
  }

  return {
    driver: 'sqlite',
    isMemory: targetPath === ':memory:',
    dbPath: targetPath,
    rawDb: db,
    boolVal: runner.boolVal,
    queryOne: runner.queryOne,
    queryAll: runner.queryAll,
    execute: runner.execute,
    insertReturningId: runner.insertReturningId,
    withTransaction,
    runMigrations,
    syncSequences: async () => {},
    ping: async () => {
      db.prepare('SELECT 1 AS ok').get();
      return true;
    },
    backupFileSync,
    close: async () => {
      db.close();
    },
  };
}

module.exports = {
  createSqliteAdapter,
  DEFAULT_DB_PATH,
};
