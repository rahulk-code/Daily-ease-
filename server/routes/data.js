'use strict';

const express = require('express');
const { asyncHandler, parseJsonCol, toIso } = require('../utils/async-handler');

const ALLOWED_MODULES = new Set(['checklist', 'sendWindowZones', 'activeTool', 'notes']);

function createDataRouter(db, requireAuth, requirePasswordChanged) {
  const router = express.Router();

  router.use(requireAuth);
  if (requirePasswordChanged) {
    router.use(requirePasswordChanged);
  }

  router.get('/data/:module', asyncHandler(async (req, res) => {
    const moduleName = String(req.params.module || '');
    if (!ALLOWED_MODULES.has(moduleName)) {
      return res.status(400).json({ error: 'Unsupported module' });
    }

    const row = await db.queryOne(
      `SELECT saved_content, updated_at
       FROM user_saved_data
       WHERE user_id = ? AND module_name = ? AND data_title = 'default'`,
      [req.user.id, moduleName]
    );

    if (!row) {
      return res.json({ module: moduleName, data: null, updatedAt: null });
    }

    res.json({
      module: moduleName,
      data: parseJsonCol(row.saved_content, null),
      updatedAt: toIso(row.updated_at),
    });
  }));

  router.put('/data/:module', asyncHandler(async (req, res) => {
    const moduleName = String(req.params.module || '');
    if (!ALLOWED_MODULES.has(moduleName)) {
      return res.status(400).json({ error: 'Unsupported module' });
    }
    if (!req.body || req.body.data === undefined) {
      return res.status(400).json({ error: 'Missing data payload' });
    }

    const serialized = JSON.stringify(req.body.data);
    if (serialized.length > 1024 * 1024) {
      return res.status(413).json({ error: 'Payload too large' });
    }

    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO user_saved_data (user_id, module_name, data_title, saved_content, created_at, updated_at)
       VALUES (?, ?, 'default', ?, ?, ?)
       ON CONFLICT(user_id, module_name, data_title) DO UPDATE SET
         saved_content = excluded.saved_content,
         updated_at = excluded.updated_at`,
      [req.user.id, moduleName, serialized, now, now]
    );

    res.json({ ok: true, updatedAt: now });
  }));

  router.get('/preferences', asyncHandler(async (req, res) => {
    const row = await db.queryOne(
      `SELECT theme_preference, dashboard_preferences, other_user_settings, updated_at
       FROM user_preferences
       WHERE user_id = ?`,
      [req.user.id]
    );

    if (!row) {
      return res.json({
        themePreference: 'light-beige',
        dashboardPreferences: {},
        otherUserSettings: {},
      });
    }

    res.json({
      themePreference: row.theme_preference,
      dashboardPreferences: parseJsonCol(row.dashboard_preferences, {}),
      otherUserSettings: parseJsonCol(row.other_user_settings, {}),
      updatedAt: toIso(row.updated_at),
    });
  }));

  router.put('/preferences', asyncHandler(async (req, res) => {
    const now = new Date().toISOString();
    const theme = String((req.body && req.body.themePreference) || 'light-beige').slice(0, 40);
    const dashboard = JSON.stringify((req.body && req.body.dashboardPreferences) || {});
    const other = JSON.stringify((req.body && req.body.otherUserSettings) || {});

    await db.execute(
      `INSERT INTO user_preferences (user_id, theme_preference, dashboard_preferences, other_user_settings, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         theme_preference = excluded.theme_preference,
         dashboard_preferences = excluded.dashboard_preferences,
         other_user_settings = excluded.other_user_settings,
         updated_at = excluded.updated_at`,
      [req.user.id, theme, dashboard, other, now, now]
    );

    res.json({ ok: true, updatedAt: now });
  }));

  return router;
}

module.exports = createDataRouter;
