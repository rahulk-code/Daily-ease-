'use strict';

try {
  require('dotenv').config({ quiet: true });
} catch (_) {
  // Optional
}

const fs = require('node:fs');
const { createDatabase } = require('../db');
const { restoreBackupSnapshot } = require('../backups');

const args = process.argv.slice(2);
const filePath = args.find((a) => !a.startsWith('--'));
const confirmOverwrite = args.includes('--confirm-overwrite');

if (!filePath) {
  console.error('Usage: npm run backup:restore -- <snapshot-file.json> [--confirm-overwrite]');
  process.exit(1);
}

(async () => {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const db = await createDatabase();
  try {
    const result = await restoreBackupSnapshot(db, raw, { confirmOverwrite });
    console.log('Database restore verified successfully:', result);
  } finally {
    await db.close();
  }
})().catch((err) => {
  console.error('Restore failed:', err.message);
  process.exit(1);
});
