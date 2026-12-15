'use strict';

const express = require('express');
const { asyncHandler, parseJsonCol } = require('../utils/async-handler');
const {
  isLoginHidden,
  hashPassword,
  verifyPassword,
  sanitizeUser,
  createSession,
  getSessionFromRequest,
  setSessionCookie,
  clearSessionCookie,
  checkRateLimit,
  recordFailedAttempt,
  clearFailedAttempts,
} = require('../auth');

function createAuthRouter(db, requireAuth, hideLoginOption) {
  const router = express.Router();
  const isHidden = () => (hideLoginOption !== undefined ? Boolean(hideLoginOption) : isLoginHidden());

  router.get('/setup-status', asyncHandler(async (req, res) => {
    const row = await db.queryOne('SELECT COUNT(*) AS cnt FROM users');
    res.json({ needsBootstrap: Number(row.cnt) === 0, loginHidden: isHidden() });
  }));

  router.post('/bootstrap-admin', asyncHandler(async (req, res) => {
    const countRow = await db.queryOne('SELECT COUNT(*) AS cnt FROM users');
    if (Number(countRow.cnt) > 0) {
      return res.status(403).json({ error: 'Initial admin already exists. Please sign in.' });
    }

    const username = String((req.body && req.body.username) || '').trim();
    const fullName = String((req.body && req.body.fullName) || '').trim();
    const email = String((req.body && req.body.email) || '').trim();
    const password = String((req.body && req.body.password) || '');

    if (!/^[a-zA-Z0-9._-]{2,32}$/.test(username)) {
      return res.status(400).json({ error: 'User ID must be 2–32 characters (letters, numbers, ., _, -).' });
    }
    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ error: 'Full name is required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);

    const userId = await db.withTransaction(async (tx) => {
      const id = await tx.insertReturningId(
        `INSERT INTO users (username, full_name, password_hash, email, role, is_active, must_change_password, created_at, updated_at, last_login)
         VALUES (?, ?, ?, ?, 'Admin', ?, ?, ?, ?, ?)`,
        [username, fullName, passwordHash, email || null, tx.boolVal(true), tx.boolVal(false), now, now, now]
      );
      await tx.execute(
        `INSERT INTO user_preferences (user_id, theme_preference, dashboard_preferences, other_user_settings, created_at, updated_at)
         VALUES (?, 'light-beige', '{}', '{}', ?, ?)`,
        [id, now, now]
      );
      return id;
    });

    const userRow = await db.queryOne('SELECT * FROM users WHERE id = ?', [userId]);
    const session = await createSession(db, userId, true);
    setSessionCookie(res, req, session.signedToken, true);

    res.status(201).json({
      user: sanitizeUser(userRow),
      csrfToken: session.csrfToken,
    });
  }));

  router.post('/login', asyncHandler(async (req, res) => {
    const username = String((req.body && req.body.username) || '').trim();
    const password = String((req.body && req.body.password) || '');
    const rememberMe = Boolean(req.body && req.body.rememberMe);

    if (!username || !password) {
      return res.status(400).json({ error: 'Please enter both User ID and password.' });
    }

    const ipKey = 'ip:' + (req.ip || 'unknown');
    const userKey = 'user:' + username.toLowerCase();

    const ipLimit = await checkRateLimit(db, ipKey);
    const userLimit = await checkRateLimit(db, userKey);
    if (ipLimit.blocked || userLimit.blocked) {
      const mins = Math.max(ipLimit.minutesLeft || 0, userLimit.minutesLeft || 0);
      return res.status(429).json({
        error: `Too many failed login attempts. Please try again in ${mins} minute(s).`,
      });
    }

    const userRow = await db.queryOne('SELECT * FROM users WHERE LOWER(username) = LOWER(?)', [username]);
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      await recordFailedAttempt(db, ipKey);
      await recordFailedAttempt(db, userKey);
      return res.status(401).json({ error: 'Invalid User ID or password.' });
    }

    if (!userRow.is_active) {
      return res.status(403).json({
        error: 'Your account has been deactivated. Please contact your administrator.',
      });
    }

    await clearFailedAttempts(db, ipKey);
    await clearFailedAttempts(db, userKey);

    const now = new Date().toISOString();
    await db.execute('UPDATE users SET last_login = ?, updated_at = ? WHERE id = ?', [now, now, userRow.id]);

    const updatedUser = await db.queryOne('SELECT * FROM users WHERE id = ?', [userRow.id]);
    const session = await createSession(db, userRow.id, rememberMe);
    setSessionCookie(res, req, session.signedToken, rememberMe);

    res.json({
      user: sanitizeUser(updatedUser),
      csrfToken: session.csrfToken,
    });
  }));

  router.post('/logout', requireAuth, asyncHandler(async (req, res) => {
    await db.execute('DELETE FROM sessions WHERE id = ?', [req.auth.sessionId]);
    clearSessionCookie(res, req);
    res.json({ ok: true });
  }));

  router.get('/me', asyncHandler(async (req, res) => {
    const session = await getSessionFromRequest(db, req);
    if (!session) {
      if (isHidden()) {
        return res.json({
          user: null,
          csrfToken: null,
          loginHidden: true,
          preferences: null,
        });
      }
      return res.status(401).json({ error: 'Authentication required' });
    }

    const prefs = await db.queryOne(
      'SELECT theme_preference, dashboard_preferences, other_user_settings FROM user_preferences WHERE user_id = ?',
      [session.user.id]
    );
    res.json({
      user: session.user,
      csrfToken: session.csrfToken,
      loginHidden: isHidden(),
      preferences: prefs
        ? {
            themePreference: prefs.theme_preference,
            dashboardPreferences: parseJsonCol(prefs.dashboard_preferences, {}),
            otherUserSettings: parseJsonCol(prefs.other_user_settings, {}),
          }
        : {
            themePreference: 'light-beige',
            dashboardPreferences: {},
            otherUserSettings: {},
          },
    });
  }));

  router.post('/change-password', requireAuth, asyncHandler(async (req, res) => {
    const currentPassword = String((req.body && req.body.currentPassword) || '');
    const newPassword = String((req.body && req.body.newPassword) || '');

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }

    const userRow = await db.queryOne('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!userRow || !verifyPassword(currentPassword, userRow.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const now = new Date().toISOString();
    const newHash = hashPassword(newPassword);
    await db.execute(
      'UPDATE users SET password_hash = ?, must_change_password = ?, updated_at = ? WHERE id = ?',
      [newHash, db.boolVal(false), now, req.user.id]
    );
    await db.execute('DELETE FROM sessions WHERE user_id = ? AND id != ?', [req.user.id, req.auth.sessionId]);

    const updatedUser = await db.queryOne('SELECT * FROM users WHERE id = ?', [req.user.id]);
    res.json({ ok: true, user: sanitizeUser(updatedUser) });
  }));

  return router;
}

module.exports = createAuthRouter;
