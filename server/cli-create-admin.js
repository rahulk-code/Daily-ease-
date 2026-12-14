'use strict';

try {
  require('dotenv').config({ quiet: true });
} catch (_) {
  // Optional
}

const { createDatabase } = require('./db');
const { hashPassword } = require('./auth');

const args = process.argv.slice(2);
if (args.length < 3) {
  console.error('Usage: npm run create-admin -- <username> "<Full Name>" <password>');
  process.exit(1);
}

const [username, fullName, password] = args;
if (!/^[a-zA-Z0-9._-]{2,32}$/.test(username)) {
  console.error('Error: User ID must be 2–32 characters (letters, numbers, ., _, -).');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Error: Password must be at least 8 characters.');
  process.exit(1);
}

(async () => {
  const db = await createDatabase();
  try {
    const existing = await db.queryOne('SELECT id FROM users WHERE LOWER(username) = LOWER(?)', [username]);
    if (existing) {
      console.error('Error: User "' + username + '" already exists.');
      process.exit(1);
    }

    const now = new Date().toISOString();
    await db.withTransaction(async (tx) => {
      const userId = await tx.insertReturningId(
        `INSERT INTO users (username, full_name, password_hash, role, is_active, must_change_password, created_at, updated_at)
         VALUES (?, ?, ?, 'Admin', ?, ?, ?, ?)`,
        [username, fullName, hashPassword(password), tx.boolVal(true), tx.boolVal(false), now, now]
      );

      await tx.execute(
        `INSERT INTO user_preferences (user_id, theme_preference, dashboard_preferences, other_user_settings, created_at, updated_at)
         VALUES (?, 'light-beige', '{}', '{}', ?, ?)`,
        [userId, now, now]
      );
    });

    console.log('Admin account "' + username + '" created successfully.');
  } finally {
    await db.close();
  }
})().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
