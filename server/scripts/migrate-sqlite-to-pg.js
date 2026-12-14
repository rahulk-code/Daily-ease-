'use strict';

try {
  require('dotenv').config({ quiet: true });
} catch (_) {
  // Optional
}

const { createDatabase } = require('../db');
const { parseJsonCol, toIso } = require('../utils/async-handler');

async function migrateSqliteToPostgres(sqliteDb, pgDb, options = {}) {
  const confirmOverwrite = Boolean(options.confirmOverwrite);

  await pgDb.runMigrations();

  const pgUserCountRow = await pgDb.queryOne('SELECT COUNT(*) AS cnt FROM users');
  if (Number(pgUserCountRow.cnt) > 0 && !confirmOverwrite) {
    throw new Error(
      `Target PostgreSQL database already has ${pgUserCountRow.cnt} user(s). Pass --confirm-overwrite to replace target records safely.`
    );
  }

  const users = await sqliteDb.queryAll('SELECT * FROM users ORDER BY id ASC');
  const prefs = await sqliteDb.queryAll('SELECT * FROM user_preferences ORDER BY id ASC');
  const saved = await sqliteDb.queryAll('SELECT * FROM user_saved_data ORDER BY id ASC');
  const sessions = await sqliteDb.queryAll('SELECT * FROM sessions ORDER BY created_at ASC');

  const nowIso = new Date().toISOString();

  await pgDb.withTransaction(async (tx) => {
    if (confirmOverwrite) {
      await tx.execute('DELETE FROM sessions');
      await tx.execute('DELETE FROM user_saved_data');
      await tx.execute('DELETE FROM user_preferences');
      await tx.execute('DELETE FROM users');
    }

    for (const u of users) {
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
          tx.boolVal(Boolean(u.is_active)),
          tx.boolVal(Boolean(u.must_change_password)),
          toIso(u.created_at),
          toIso(u.updated_at),
          toIso(u.last_login),
        ]
      );
    }

    for (const p of prefs) {
      await tx.execute(
        `INSERT INTO user_preferences (id, user_id, theme_preference, dashboard_preferences, other_user_settings, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          p.id,
          p.user_id,
          p.theme_preference || 'light-beige',
          JSON.stringify(parseJsonCol(p.dashboard_preferences, {})),
          JSON.stringify(parseJsonCol(p.other_user_settings, {})),
          toIso(p.created_at),
          toIso(p.updated_at),
        ]
      );
    }

    for (const d of saved) {
      await tx.execute(
        `INSERT INTO user_saved_data (id, user_id, module_name, data_title, saved_content, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          d.id,
          d.user_id,
          d.module_name,
          d.data_title || 'default',
          JSON.stringify(parseJsonCol(d.saved_content, {})),
          toIso(d.created_at),
          toIso(d.updated_at),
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
  });

  await pgDb.syncSequences();

  // Verify exact counts and referential integrity
  const pgUsers = Number((await pgDb.queryOne('SELECT COUNT(*) AS cnt FROM users')).cnt);
  const pgPrefs = Number((await pgDb.queryOne('SELECT COUNT(*) AS cnt FROM user_preferences')).cnt);
  const pgSaved = Number((await pgDb.queryOne('SELECT COUNT(*) AS cnt FROM user_saved_data')).cnt);
  const orphanPrefs = Number((await pgDb.queryOne(
    'SELECT COUNT(*) AS cnt FROM user_preferences p LEFT JOIN users u ON u.id = p.user_id WHERE u.id IS NULL'
  )).cnt);
  const orphanSaved = Number((await pgDb.queryOne(
    'SELECT COUNT(*) AS cnt FROM user_saved_data d LEFT JOIN users u ON u.id = d.user_id WHERE u.id IS NULL'
  )).cnt);

  if (pgUsers !== users.length || pgPrefs !== prefs.length || pgSaved !== saved.length) {
    throw new Error('Migration verification failed: row counts do not match.');
  }
  if (orphanPrefs !== 0 || orphanSaved !== 0) {
    throw new Error('Migration verification failed: orphan foreign key rows detected.');
  }

  return {
    users: pgUsers,
    user_preferences: pgPrefs,
    user_saved_data: pgSaved,
    active_sessions_migrated: sessions.filter((s) => toIso(s.expires_at) > nowIso).length,
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const confirmOverwrite = args.includes('--confirm-overwrite');
  const sqlitePath = process.env.OPS_DB_PATH || undefined;
  const pgUrl = process.env.DATABASE_URL;

  if (!pgUrl) {
    console.error('Error: DATABASE_URL environment variable must be set to your PostgreSQL connection string.');
    process.exit(1);
  }

  (async () => {
    const sqliteDb = await createDatabase({ dbPath: sqlitePath, forceSqlite: true });
    let preBackup = null;
    if (!sqliteDb.isMemory && typeof sqliteDb.backupFileSync === 'function') {
      preBackup = sqliteDb.backupFileSync();
      console.log('Created pre-migration SQLite backup:', preBackup);
    }

    const pgDb = await createDatabase({ connectionString: pgUrl });
    try {
      const counts = await migrateSqliteToPostgres(sqliteDb, pgDb, { confirmOverwrite });
      console.log('SQLite -> PostgreSQL migration completed & verified:', counts);
    } finally {
      await sqliteDb.close();
      await pgDb.close();
    }
  })().catch((err) => {
    console.error('Migration failed:', err.message);
    process.exit(1);
  });
}

module.exports = { migrateSqliteToPostgres };
