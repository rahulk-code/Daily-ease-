'use strict';

try {
  require('dotenv').config({ quiet: true });
} catch (_) {
  // Optional
}

const { createDatabase } = require('./db');
const { ensureInitialAdmin } = require('./init-admin');

(async () => {
  const db = await createDatabase();
  try {
    const result = await ensureInitialAdmin(db, {
      username: process.argv[2],
      fullName: process.argv[3],
    });

    if (!result.created) {
      console.log(`An Admin account already exists ("${result.username}"). No duplicate created and no password overwritten.`);
      console.log('If you need to reset the password, run: npm run reset-admin');
    } else {
      console.log('==============================================================');
      console.log(' INITIAL ADMIN ACCOUNT CREATED (SAVE THESE CREDENTIALS NOW)');
      console.log('--------------------------------------------------------------');
      console.log(` Username           : ${result.username}`);
      console.log(` Temporary Password : ${result.temporaryPassword}`);
      console.log(' Role               : Admin');
      console.log(' Requirement        : Must change password on first login');
      console.log('==============================================================');
    }
  } finally {
    await db.close();
  }
})().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
