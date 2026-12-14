'use strict';

require('../utils/load-env').loadEnvFiles();

const { createDatabase } = require('../db');

(async () => {
  const db = await createDatabase({ autoMigrate: false });
  try {
    const applied = await db.runMigrations();
    if (applied.length === 0) {
      console.log(`Database schema (${db.driver}) is already up to date.`);
    } else {
      console.log(`Applied ${applied.length} migration(s) to ${db.driver}:`, applied.join(', '));
    }
  } finally {
    await db.close();
  }
})().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
