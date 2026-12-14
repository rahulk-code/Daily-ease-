'use strict';

const crypto = require('node:crypto');
const { hashPassword } = require('./auth');

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%&*-_+=';
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

function pickChar(alphabet) {
  return alphabet[crypto.randomInt(0, alphabet.length)];
}

function generateTemporaryPassword(length = 16) {
  const chars = [
    pickChar(UPPER),
    pickChar(LOWER),
    pickChar(DIGITS),
    pickChar(SYMBOLS),
  ];
  while (chars.length < length) {
    chars.push(pickChar(ALL_CHARS));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

async function ensureInitialAdmin(db, options = {}) {
  const existingAdmin = await db.queryOne("SELECT id, username FROM users WHERE role = 'Admin' LIMIT 1");
  if (existingAdmin) {
    return {
      created: false,
      username: existingAdmin.username,
    };
  }

  let baseUsername = String(options.username || process.env.INITIAL_ADMIN_USERNAME || 'admin').trim();
  if (!/^[a-zA-Z0-9._-]{2,32}$/.test(baseUsername)) {
    baseUsername = 'admin';
  }

  let candidate = baseUsername;
  const conflict = await db.queryOne('SELECT id FROM users WHERE LOWER(username) = LOWER(?)', [candidate]);
  if (conflict) {
    candidate = `ops_${baseUsername}`.slice(0, 32);
  }

  const fullName = String(options.fullName || 'Workspace Administrator').trim();
  const temporaryPassword = generateTemporaryPassword(16);
  const now = new Date().toISOString();

  await db.withTransaction(async (tx) => {
    const userId = await tx.insertReturningId(
      `INSERT INTO users (username, full_name, password_hash, email, role, is_active, must_change_password, created_at, updated_at)
       VALUES (?, ?, ?, NULL, 'Admin', ?, ?, ?, ?)`,
      [candidate, fullName, hashPassword(temporaryPassword), tx.boolVal(true), tx.boolVal(true), now, now]
    );

    await tx.execute(
      `INSERT INTO user_preferences (user_id, theme_preference, dashboard_preferences, other_user_settings, created_at, updated_at)
       VALUES (?, 'light-beige', '{}', '{}', ?, ?)`,
      [userId, now, now]
    );
  });

  return {
    created: true,
    username: candidate,
    temporaryPassword,
    mustChangePassword: true,
  };
}

async function resetAdminPassword(db, targetUsername, suppliedPassword) {
  let userRow = null;
  if (targetUsername) {
    userRow = await db.queryOne(
      'SELECT id, username, role FROM users WHERE LOWER(username) = LOWER(?)',
      [String(targetUsername).trim()]
    );
  } else {
    userRow = await db.queryOne("SELECT id, username, role FROM users WHERE role = 'Admin' ORDER BY id ASC LIMIT 1");
  }

  if (!userRow) {
    throw new Error('No matching Admin account found.');
  }

  const newPassword = suppliedPassword && suppliedPassword.length >= 8
    ? String(suppliedPassword)
    : generateTemporaryPassword(16);
  const now = new Date().toISOString();

  await db.withTransaction(async (tx) => {
    await tx.execute(
      `UPDATE users
       SET password_hash = ?, role = 'Admin', is_active = ?, must_change_password = ?, updated_at = ?
       WHERE id = ?`,
      [hashPassword(newPassword), tx.boolVal(true), tx.boolVal(true), now, userRow.id]
    );
    await tx.execute('DELETE FROM sessions WHERE user_id = ?', [userRow.id]);
  });

  return {
    username: userRow.username,
    temporaryPassword: newPassword,
    mustChangePassword: true,
  };
}

module.exports = {
  generateTemporaryPassword,
  ensureInitialAdmin,
  resetAdminPassword,
};
