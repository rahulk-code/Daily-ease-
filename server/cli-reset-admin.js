'use strict';

try {
  require('dotenv').config({ quiet: true });
} catch (_) {
  // Optional
}

const { createDatabase } = require('./db');
const { resetAdminPassword } = require('./init-admin');

const username = process.argv[2] || '';
const suppliedPassword = process.argv[3] || '';

if (suppliedPassword && suppliedPassword.length < 8) {
  console.error('Error: Supplied password must be at least 8 characters.');
  process.exit(1);
}

(async () => {
  const db = await createDatabase();
  try {
    const result = await resetAdminPassword(db, username, suppliedPassword);
    console.log('==============================================================');
    console.log(' ADMIN PASSWORD RESET SUCCESSFUL');
    console.log('--------------------------------------------------------------');
    console.log(` Username           : ${result.username}`);
    console.log(` Temporary Password : ${result.temporaryPassword}`);
    console.log(' Requirement        : Must change password on next login');
    console.log('==============================================================');
  } finally {
    await db.close();
  }
})().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
