'use strict';

try {
  require('dotenv').config({ quiet: true });
} catch (_) {
  // Optional
}

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createDatabase } = require('../db');
const { exportLogicalSnapshot } = require('../backups');
const { parseJsonCol, toIso } = require('../utils/async-handler');

async function migratePostgresToPostgres(sourceDb, targetDb, options = {}) {
  const confirmOverwrite = Boolean(options.confirmOverwrite);

  await targetDb.runMigrations();

  const existing = await targetDb.queryOne('SELECT COUNT(*) AS cnt FROM users');
  if (Number(existing.cnt) > 0 && !confirmOverwrite) {
    throw new Error(
      `Target PostgreSQL database already contains ${existing.cnt} user(s). Pass --confirm-overwrite to replace target records safely.`
    );
  }

  // Read-only export from source DB (never modifies Railway source)
  const snapshot = await exportLogicalSnapshot(sourceDb);
  const sessions = await sourceDb.queryAll('SELECT * FROM sessions ORDER BY created_at ASC');
  const existingBackups = await sourceDb.queryAll('SELECT * FROM backup_snapshots ORDER BY id ASC');
  const nowIso = new Date().toISOString();

  let backupFileWritten = null;
  if (options.backupOutDir) {
    fs.mkdirSync(options.backupOutDir, { recursive: true });
    const stamp = nowIso.replace(/[:.]/g, '-');
    backupFileWritten = path.join(options.backupOutDir, `pre_neon_migration_${stamp}.json`);
    const checksum = crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    fs.writeFileSync(backupFileWritten, JSON.stringify({ checksum, snapshot }, null, 2), 'utf8');
  }

  await targetDb.withTransaction(async (tx) => {
    if (confirmOverwrite) {
      await tx.execute('DELETE FROM backup_snapshots');
      await tx.execute('DELETE FROM sessions');
      await tx.execute('DELETE FROM user_saved_data');
      await tx.execute('DELETE FROM user_preferences');
      await tx.execute('DELETE FROM users');
    }

    for (const u of snapshot.data.users) {
      await tx.execute(
        `INSERT INTO users (id, username, full_name, password_hash, email, role, is_active, must_change_password, created_at, updated_at, last_login)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          u.id,
          u.username,
          u.full_name,
          u.password_hash,
          u.email || null,
          u.role,
          tx.boolVal(u.is_active),
          tx.boolVal(u.must_change_password),
          u.created_at,
          u.updated_at,
          u.last_login || null,
        ]
      );
    }

    for (const p of snapshot.data.user_preferences) {
      await tx.execute(
        `INSERT INTO user_preferences (id, user_id, theme_preference, dashboard_preferences, other_user_settings, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          p.id,
          p.user_id,
          p.theme_preference || 'light-beige',
          JSON.stringify(p.dashboard_preferences || {}),
          JSON.stringify(p.other_user_settings || {}),
          p.created_at,
          p.updated_at,
        ]
      );
    }

    for (const d of snapshot.data.user_saved_data) {
      await tx.execute(
        `INSERT INTO user_saved_data (id, user_id, module_name, data_title, saved_content, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          d.id,
          d.user_id,
          d.module_name,
          d.data_title || 'default',
          JSON.stringify(d.saved_content ?? {}),
          d.created_at,
          d.updated_at,
        ]
      );
    }

    for (const s of sessions) {
      if (toIso(s.expires_at) > nowIso) {
        await tx.execute(
          `INSERT INTO sessions (id, user_id, csrf_token, remember_me, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            s.id,
            s.user_id,
            s.csrf_token,
            tx.boolVal(Boolean(s.remember_me)),
            toIso(s.expires_at),
            toIso(s.created_at),
          ]
        );
      }
    }

    for (const b of existingBackups) {
      await tx.execute(
        `INSERT INTO backup_snapshots (id, backup_type, filename, row_counts, payload_json, checksum_sha256, size_bytes, status, error_message, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          b.id,
          b.backup_type,
          b.filename,
          JSON.stringify(parseJsonCol(b.row_counts, {})),
          JSON.stringify(parseJsonCol(b.payload_json, {})),
          b.checksum_sha256,
          b.size_bytes,
          b.status,
          b.error_message || null,
          b.created_by || 'migrated',
          toIso(b.created_at),
        ]
      );
    }
  });

  await targetDb.syncSequences();

  const targetUsers = Number((await targetDb.queryOne('SELECT COUNT(*) AS cnt FROM users')).cnt);
  const targetPrefs = Number((await targetDb.queryOne('SELECT COUNT(*) AS cnt FROM user_preferences')).cnt);
  const targetSaved = Number((await targetDb.queryOne('SELECT COUNT(*) AS cnt FROM user_saved_data')).cnt);
  const orphanPrefs = Number((await targetDb.queryOne(
    'SELECT COUNT(*) AS cnt FROM user_preferences p LEFT JOIN users u ON u.id = p.user_id WHERE u.id IS NULL'
  )).cnt);
  const orphanSaved = Number((await targetDb.queryOne(
    'SELECT COUNT(*) AS cnt FROM user_saved_data d LEFT JOIN users u ON u.id = d.user_id WHERE u.id IS NULL'
  )).cnt);

  if (
    targetUsers !== snapshot.data.users.length ||
    targetPrefs !== snapshot.data.user_preferences.length ||
    targetSaved !== snapshot.data.user_saved_data.length
  ) {
    throw new Error('PG-to-PG migration verification failed: record count mismatch.');
  }
  if (orphanPrefs !== 0 || orphanSaved !== 0) {
    throw new Error('PG-to-PG migration verification failed: orphan foreign keys found.');
  }

  return {
    backupFileWritten,
    users: targetUsers,
    user_preferences: targetPrefs,
    user_saved_data: targetSaved,
    active_sessions_migrated: sessions.filter((s) => toIso(s.expires_at) > nowIso).length,
    backup_snapshots_migrated: existingBackups.length,
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const confirmOverwrite = args.includes('--confirm-overwrite');
  const sourceUrl = process.env.SOURCE_DATABASE_URL;
  const targetUrl = process.env.TARGET_DATABASE_URL || process.env.DATABASE_URL;

  if (!sourceUrl || !targetUrl) {
    console.error('Usage: SOURCE_DATABASE_URL="<Railway Public PG URL>" TARGET_DATABASE_URL="<Neon PG URL>" npm run db:migrate-pg-to-pg [-- --confirm-overwrite]');
    process.exit(1);
  }

  (async () => {
    const sourceDb = await createDatabase({ connectionString: sourceUrl, autoMigrate: false });
    const targetDb = await createDatabase({ connectionString: targetUrl, autoMigrate: false });
    try {
      const backupOutDir = path.join(__dirname, '..', '..', 'data', 'backups');
      const result = await migratePostgresToPostgres(sourceDb, targetDb, { confirmOverwrite, backupOutDir });
      console.log('Railway PG -> Neon PG migration verified:', result);
    } finally {
      await sourceDb.close();
      await targetDb.close();
    }
  })().catch((err) => {
    console.error('Migration failed:', err.message);
    process.exit(1);
  });
}

module.exports = { migratePostgresToPostgres };
