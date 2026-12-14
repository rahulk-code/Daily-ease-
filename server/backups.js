'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const logger = require('./logger');
const { toIso, parseJsonCol } = require('./utils/async-handler');

function canonicalJson(val) {
  if (val === null || typeof val !== 'object') {
    return JSON.stringify(val);
  }
  if (Array.isArray(val)) {
    return '[' + val.map((item) => canonicalJson(item)).join(',') + ']';
  }
  const keys = Object.keys(val).sort();
  return '{' + keys
    .filter((k) => val[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(val[k])}`)
    .join(',') + '}';
}

async function exportLogicalSnapshot(db) {
  const users = await db.queryAll(
    `SELECT id, username, full_name, password_hash, email, role, is_active, must_change_password, created_at, updated_at, last_login
     FROM users ORDER BY id ASC`
  );
  const preferences = await db.queryAll(
    `SELECT id, user_id, theme_preference, dashboard_preferences, other_user_settings, created_at, updated_at
     FROM user_preferences ORDER BY id ASC`
  );
  const savedData = await db.queryAll(
    `SELECT id, user_id, module_name, data_title, saved_content, created_at, updated_at
     FROM user_saved_data ORDER BY id ASC`
  );

  const normalized = {
    users: users.map((u) => ({
      id: Number(u.id),
      username: u.username,
      full_name: u.full_name,
      password_hash: u.password_hash,
      email: u.email || null,
      role: u.role,
      is_active: Boolean(u.is_active),
      must_change_password: Boolean(u.must_change_password),
      created_at: toIso(u.created_at),
      updated_at: toIso(u.updated_at),
      last_login: toIso(u.last_login),
    })),
    user_preferences: preferences.map((p) => ({
      id: Number(p.id),
      user_id: Number(p.user_id),
      theme_preference: p.theme_preference,
      dashboard_preferences: parseJsonCol(p.dashboard_preferences, {}),
      other_user_settings: parseJsonCol(p.other_user_settings, {}),
      created_at: toIso(p.created_at),
      updated_at: toIso(p.updated_at),
    })),
    user_saved_data: savedData.map((d) => ({
      id: Number(d.id),
      user_id: Number(d.user_id),
      module_name: d.module_name,
      data_title: d.data_title,
      saved_content: parseJsonCol(d.saved_content, {}),
      created_at: toIso(d.created_at),
      updated_at: toIso(d.updated_at),
    })),
  };

  return {
    formatVersion: 1,
    driver: db.driver,
    createdAt: new Date().toISOString(),
    rowCounts: {
      users: normalized.users.length,
      user_preferences: normalized.user_preferences.length,
      user_saved_data: normalized.user_saved_data.length,
    },
    data: normalized,
  };
}

async function pruneOldBackups(db, retentionDays) {
  const days = Math.max(1, Number(retentionDays || process.env.BACKUP_RETENTION_DAYS || 30));
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  // Always retain at least the 7 most recent snapshots regardless of age
  const recent = await db.queryAll('SELECT id FROM backup_snapshots ORDER BY id DESC LIMIT 7');
  const keepIds = new Set(recent.map((r) => Number(r.id)));
  const candidates = await db.queryAll('SELECT id, created_at FROM backup_snapshots ORDER BY id ASC');
  for (const row of candidates) {
    if (!keepIds.has(Number(row.id)) && toIso(row.created_at) < cutoff) {
      await db.execute('DELETE FROM backup_snapshots WHERE id = ?', [row.id]);
    }
  }
}

async function createBackupSnapshot(db, options = {}) {
  const backupType = options.backupType || 'manual';
  const createdBy = options.createdBy || 'system';
  const now = new Date().toISOString();
  const stamp = now.replace(/[:.]/g, '-');
  const filename = `ops_snapshot_${stamp}.json`;

  try {
    const snapshot = await exportLogicalSnapshot(db);
    const serializedPayload = JSON.stringify(snapshot);
    const checksum = crypto.createHash('sha256').update(canonicalJson(snapshot)).digest('hex');
    const sizeBytes = Buffer.byteLength(serializedPayload, 'utf8');

    const snapshotId = await db.insertReturningId(
      `INSERT INTO backup_snapshots
       (backup_type, filename, row_counts, payload_json, checksum_sha256, size_bytes, status, error_message, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'completed', NULL, ?, ?)`,
      [
        backupType,
        filename,
        JSON.stringify(snapshot.rowCounts),
        serializedPayload,
        checksum,
        sizeBytes,
        createdBy,
        now,
      ]
    );

    await pruneOldBackups(db, options.retentionDays);

    let diskFile = null;
    const backupDir = options.backupDir || process.env.BACKUP_DIR;
    if (backupDir) {
      fs.mkdirSync(backupDir, { recursive: true });
      diskFile = path.join(backupDir, filename);
      fs.writeFileSync(diskFile, JSON.stringify({ checksum, snapshot }, null, 2), 'utf8');
    } else if (db.driver === 'sqlite' && !db.isMemory && typeof db.backupFileSync === 'function') {
      diskFile = db.backupFileSync();
    }

    logger.info('database_backup_completed', {
      snapshotId,
      backupType,
      filename,
      rowCounts: snapshot.rowCounts,
      sizeBytes,
    });

    return {
      id: snapshotId,
      filename,
      diskFile: diskFile ? path.basename(diskFile) : null,
      checksum,
      sizeBytes,
      rowCounts: snapshot.rowCounts,
      createdAt: now,
    };
  } catch (err) {
    await logger.sendAlert('Database backup failed', { backupType, error: err.message });
    throw err;
  }
}

async function restoreBackupSnapshot(db, input, options = {}) {
  let snapshot = input;
  if (input && input.snapshot && input.checksum) {
    const actualChecksum = crypto
      .createHash('sha256')
      .update(canonicalJson(input.snapshot))
      .digest('hex');
    if (actualChecksum !== input.checksum) {
      throw new Error('Backup checksum verification failed. File may be corrupted.');
    }
    snapshot = input.snapshot;
  }

  if (!snapshot || !snapshot.data || !Array.isArray(snapshot.data.users)) {
    throw new Error('Invalid backup snapshot format.');
  }

  const existing = await db.queryOne('SELECT COUNT(*) AS cnt FROM users');
  if (Number(existing.cnt) > 0 && !options.confirmOverwrite) {
    throw new Error('Target database is not empty. Pass confirmOverwrite=true to restore.');
  }

  await db.withTransaction(async (tx) => {
    if (options.confirmOverwrite) {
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

    for (const p of snapshot.data.user_preferences || []) {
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

    for (const d of snapshot.data.user_saved_data || []) {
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
  });

  await db.syncSequences();

  return {
    restoredCounts: {
      users: snapshot.data.users.length,
      user_preferences: (snapshot.data.user_preferences || []).length,
      user_saved_data: (snapshot.data.user_saved_data || []).length,
    },
  };
}

async function listBackups(db, limit = 15) {
  const rows = await db.queryAll(
    `SELECT id, backup_type, filename, row_counts, checksum_sha256, size_bytes, status, error_message, created_by, created_at
     FROM backup_snapshots
     ORDER BY id DESC
     LIMIT ?`,
    [Number(limit)]
  );
  return rows.map((r) => ({
    id: r.id,
    backupType: r.backup_type,
    filename: r.filename,
    rowCounts: parseJsonCol(r.row_counts, {}),
    checksum: r.checksum_sha256,
    sizeBytes: r.size_bytes,
    status: r.status,
    errorMessage: r.error_message || null,
    createdBy: r.created_by || 'system',
    createdAt: toIso(r.created_at),
  }));
}

async function getBackupById(db, id) {
  const row = await db.queryOne('SELECT * FROM backup_snapshots WHERE id = ?', [Number(id)]);
  if (!row) return null;
  return {
    id: row.id,
    filename: row.filename,
    checksum: row.checksum_sha256,
    snapshot: parseJsonCol(row.payload_json, null),
    createdAt: toIso(row.created_at),
  };
}

function startBackupScheduler(db) {
  if (process.env.ENABLE_AUTO_BACKUP === 'false' || db.isMemory) {
    return { stop: () => {} };
  }

  const intervalHours = Math.max(1, Number(process.env.BACKUP_INTERVAL_HOURS || 24));
  const intervalMs = intervalHours * 60 * 60 * 1000;

  async function maybeRunDailyBackup() {
    try {
      const latest = await db.queryOne('SELECT created_at FROM backup_snapshots ORDER BY id DESC LIMIT 1');
      if (latest) {
        const ageMs = Date.now() - new Date(toIso(latest.created_at)).getTime();
        if (ageMs < intervalMs * 0.9) return;
      }
      await createBackupSnapshot(db, { backupType: 'scheduled', createdBy: 'scheduler' });
    } catch (err) {
      logger.error('scheduled_backup_error', { error: err.message });
    }
  }

  const initialTimer = setTimeout(maybeRunDailyBackup, 15000);
  if (typeof initialTimer.unref === 'function') initialTimer.unref();

  const recurringTimer = setInterval(maybeRunDailyBackup, Math.min(intervalMs, 6 * 60 * 60 * 1000));
  if (typeof recurringTimer.unref === 'function') recurringTimer.unref();

  return {
    stop() {
      clearTimeout(initialTimer);
      clearInterval(recurringTimer);
    },
  };
}

module.exports = {
  exportLogicalSnapshot,
  createBackupSnapshot,
  restoreBackupSnapshot,
  listBackups,
  getBackupById,
  startBackupScheduler,
};
