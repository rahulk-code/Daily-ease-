'use strict';

const express = require('express');
const { asyncHandler } = require('../utils/async-handler');
const { hashPassword, sanitizeUser } = require('../auth');
const { createBackupSnapshot, restoreBackupSnapshot, listBackups, getBackupById } = require('../backups');

function createAdminRouter(db, dbPath, requireAuth, requireAdmin, requirePasswordChanged) {
  const router = express.Router();

  router.use(requireAuth, requireAdmin);
  if (requirePasswordChanged) {
    router.use(requirePasswordChanged);
  }

  router.get('/users', asyncHandler(async (req, res) => {
    const rows = await db.queryAll(
      `SELECT id, username, full_name, email, role, is_active, must_change_password, created_at, updated_at, last_login
       FROM users
       ORDER BY created_at DESC, id DESC`
    );
    res.json({ users: rows.map(sanitizeUser) });
  }));

  router.post('/users', asyncHandler(async (req, res) => {
    const username = String((req.body && req.body.username) || '').trim();
    const fullName = String((req.body && req.body.fullName) || '').trim();
    const email = String((req.body && req.body.email) || '').trim();
    const password = String((req.body && req.body.password) || '');
    const role = req.body && req.body.role === 'Admin' ? 'Admin' : 'User';

    if (!/^[a-zA-Z0-9._-]{2,32}$/.test(username)) {
      return res.status(400).json({ error: 'User ID must be 2–32 characters (letters, numbers, ., _, -).' });
    }
    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ error: 'Full name is required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Initial password must be at least 8 characters.' });
    }

    const existing = await db.queryOne('SELECT id FROM users WHERE LOWER(username) = LOWER(?)', [username]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this User ID already exists.' });
    }

    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);

    const userId = await db.withTransaction(async (tx) => {
      const id = await tx.insertReturningId(
        `INSERT INTO users (username, full_name, password_hash, email, role, is_active, must_change_password, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [username, fullName, passwordHash, email || null, role, tx.boolVal(true), tx.boolVal(false), now, now]
      );
      await tx.execute(
        `INSERT INTO user_preferences (user_id, theme_preference, dashboard_preferences, other_user_settings, created_at, updated_at)
         VALUES (?, 'light-beige', '{}', '{}', ?, ?)`,
        [id, now, now]
      );
      return id;
    });

    const created = await db.queryOne('SELECT * FROM users WHERE id = ?', [userId]);
    res.status(201).json({ user: sanitizeUser(created) });
  }));

  router.patch('/users/:id/status', asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'You cannot deactivate your own account.' });
    }

    const target = await db.queryOne('SELECT * FROM users WHERE id = ?', [targetId]);
    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }

    const isActive = Boolean(req.body && req.body.isActive);
    const now = new Date().toISOString();
    await db.execute('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?', [db.boolVal(isActive), now, targetId]);
    if (!isActive) {
      await db.execute('DELETE FROM sessions WHERE user_id = ?', [targetId]);
    }

    const updated = await db.queryOne('SELECT * FROM users WHERE id = ?', [targetId]);
    res.json({ user: sanitizeUser(updated) });
  }));

  router.patch('/users/:id/role', asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    const nextRole = req.body && req.body.role === 'Admin' ? 'Admin' : 'User';
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    if (targetId === req.user.id && nextRole !== 'Admin') {
      return res.status(400).json({ error: 'You cannot remove your own Admin role.' });
    }

    const target = await db.queryOne('SELECT * FROM users WHERE id = ?', [targetId]);
    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }

    const now = new Date().toISOString();
    await db.execute('UPDATE users SET role = ?, updated_at = ? WHERE id = ?', [nextRole, now, targetId]);
    const updated = await db.queryOne('SELECT * FROM users WHERE id = ?', [targetId]);
    res.json({ user: sanitizeUser(updated) });
  }));

  router.post('/users/:id/reset-password', asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    const newPassword = String((req.body && req.body.newPassword) || '');
    const requireChange = Boolean(req.body && req.body.requirePasswordChange);
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }

    const target = await db.queryOne('SELECT id FROM users WHERE id = ?', [targetId]);
    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }

    const now = new Date().toISOString();
    const newHash = hashPassword(newPassword);
    await db.execute(
      'UPDATE users SET password_hash = ?, must_change_password = ?, updated_at = ? WHERE id = ?',
      [newHash, db.boolVal(requireChange), now, targetId]
    );
    await db.execute('DELETE FROM sessions WHERE user_id = ?', [targetId]);

    res.json({ ok: true });
  }));

  router.delete('/users/:id', asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own account.' });
    }

    const target = await db.queryOne('SELECT id FROM users WHERE id = ?', [targetId]);
    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }

    await db.execute('DELETE FROM users WHERE id = ?', [targetId]);
    res.json({ ok: true });
  }));

  router.post('/backup', asyncHandler(async (req, res) => {
    const result = await createBackupSnapshot(db, {
      backupType: 'manual',
      createdBy: req.user.username,
    });
    res.json({
      ok: true,
      id: result.id,
      filename: result.diskFile || result.filename,
      checksum: result.checksum,
      rowCounts: result.rowCounts,
    });
  }));

  router.get('/backups', asyncHandler(async (req, res) => {
    const backups = await listBackups(db, 20);
    res.json({ backups });
  }));

  router.get('/backups/:id/download', asyncHandler(async (req, res) => {
    const item = await getBackupById(db, req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Backup snapshot not found' });
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${item.filename}"`);
    res.send(JSON.stringify({ checksum: item.checksum, snapshot: item.snapshot }, null, 2));
  }));

  router.post('/backups/restore', asyncHandler(async (req, res) => {
    const backup = req.body && req.body.backup;
    const confirmOverwrite = Boolean(req.body && req.body.confirmOverwrite);
    if (!backup || typeof backup !== 'object') {
      return res.status(400).json({ error: 'Missing JSON backup payload.' });
    }
    try {
      const result = await restoreBackupSnapshot(db, backup, { confirmOverwrite });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }));

  return router;
}

module.exports = createAdminRouter;
