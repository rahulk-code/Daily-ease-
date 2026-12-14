'use strict';

try {
  require('dotenv').config({ quiet: true });
} catch (_) {
  // Optional
}

const path = require('node:path');
const { createDatabase } = require('../db');
const { createBackupSnapshot } = require('../backups');

(async () => {
  const backupDir = process.env.BACKUP_DIR || path.join(__dirname, '..', '..', 'data', 'backups');
  const db = await createDatabase();
  try {
    const result = await createBackupSnapshot(db, {
      backupType: 'cli',
      createdBy: 'cli',
      backupDir,
    });
    console.log('Backup created successfully:', result);
  } finally {
    await db.close();
  }
})().catch((err) => {
  console.error('Backup failed:', err.message);
  process.exit(1);
});
