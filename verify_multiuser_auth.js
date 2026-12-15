'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { PGlite } = require('@electric-sql/pglite');

const { createApp } = require('./server');
const { createDatabase } = require('./server/db');
const { shouldUseSsl, buildPoolConfig, isTransientPgError, wrapRunner } = require('./server/db/postgres-adapter');
const { ensureInitialAdmin, resetAdminPassword } = require('./server/init-admin');
const { createBackupSnapshot, restoreBackupSnapshot, listBackups } = require('./server/backups');
const { migrateSqliteToPostgres } = require('./server/scripts/migrate-sqlite-to-pg');
const { migratePostgresToPostgres } = require('./server/scripts/migrate-pg-to-pg');

function request(server, method, reqPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const opts = {
      hostname: '127.0.0.1',
      port: addr.port,
      path: reqPath,
      method,
      headers: { ...headers },
    };
    let payload = null;
    if (body !== null) {
      payload = JSON.stringify(body);
      opts.headers['Content-Type'] = 'application/json';
      opts.headers['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(data);
        } catch (_) {
          // non-JSON
        }
        resolve({ status: res.statusCode, headers: res.headers, body: data, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function extractCookie(res) {
  const setCookie = res.headers['set-cookie'];
  if (!setCookie || !setCookie.length) return '';
  return setCookie.map((c) => c.split(';')[0]).join('; ');
}

async function runCoreSuite(appOptions, expectedDriver) {
  const { app, db } = await createApp(appOptions);
  assert.strictEqual(db.driver, expectedDriver);

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    // Health endpoint check
    let res = await request(server, 'GET', '/healthz');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.status, 'ok');
    assert.strictEqual(res.json.db, 'connected');
    assert.strictEqual(res.json.driver, expectedDriver);

    // 1. Setup status & Admin bootstrap + login
    res = await request(server, 'GET', '/api/auth/setup-status');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.needsBootstrap, true);

    res = await request(server, 'GET', '/login.html');
    assert.strictEqual(res.status, 200);
    assert(res.body.includes('Welcome Back!'));

    res = await request(server, 'GET', '/login.css');
    assert.strictEqual(res.status, 200);
    assert(res.body.includes('#F8F7F4') && res.body.includes('#B6532D'));

    res = await request(server, 'POST', '/api/auth/bootstrap-admin', {
      fullName: 'Rahul Admin',
      username: 'rahul',
      email: 'rahul@company.com',
      password: 'AdminPassword123!',
    });
    assert.strictEqual(res.status, 201);
    const adminCookie = extractCookie(res);
    const adminCsrf = res.json.csrfToken;
    assert(adminCookie && adminCsrf);

    // 2. Admin creates Employee A, Employee B, and 2-char user "01"
    res = await request(
      server,
      'POST',
      '/api/admin/users',
      { fullName: 'Employee A', username: 'empa', password: 'EmpAPassword123!', role: 'User' },
      { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf }
    );
    assert.strictEqual(res.status, 201);
    const empAId = res.json.user.id;

    res = await request(
      server,
      'POST',
      '/api/admin/users',
      { fullName: 'Employee B', username: 'empb', password: 'EmpBPassword123!', role: 'User' },
      { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf }
    );
    assert.strictEqual(res.status, 201);

    res = await request(
      server,
      'POST',
      '/api/admin/users',
      { fullName: 'Rahul', username: '01', password: 'RahulPassword123!', role: 'Admin' },
      { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf }
    );
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.json.user.username, '01');

    // 3. Employee A logs in
    res = await request(server, 'POST', '/api/auth/login', {
      username: 'empa',
      password: 'EmpAPassword123!',
      rememberMe: true,
    });
    assert.strictEqual(res.status, 200);
    const empACookie = extractCookie(res);
    const empACsrf = res.json.csrfToken;

    // 4. Employee B logs in
    res = await request(server, 'POST', '/api/auth/login', {
      username: 'empb',
      password: 'EmpBPassword123!',
      rememberMe: false,
    });
    assert.strictEqual(res.status, 200);
    const empBCookie = extractCookie(res);

    // 5 & 6. Data isolation: Employee A saves data, Employee B cannot see it
    res = await request(
      server,
      'PUT',
      '/api/data/checklist',
      { data: { tasks: [{ title: 'EmpA Secret Task' }] } },
      { Cookie: empACookie, 'X-CSRF-Token': empACsrf }
    );
    assert.strictEqual(res.status, 200);

    res = await request(server, 'GET', '/api/data/checklist', null, { Cookie: empBCookie });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.data, null);

    // 8. Refreshing maintains valid session (/api/auth/me)
    res = await request(server, 'GET', '/api/auth/me', null, { Cookie: empACookie });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.user.username, 'empa');

    // 13. Unauthorized user cannot access admin APIs
    res = await request(server, 'GET', '/api/admin/users', null, { Cookie: empACookie });
    assert.strictEqual(res.status, 403);

    // 7. Logging out prevents access to protected pages/APIs
    res = await request(server, 'POST', '/api/auth/logout', {}, { Cookie: empACookie, 'X-CSRF-Token': empACsrf });
    assert.strictEqual(res.status, 200);
    res = await request(server, 'GET', '/api/auth/me', null, { Cookie: empACookie });
    assert.strictEqual(res.status, 401);
    res = await request(server, 'GET', '/', null, { Cookie: empACookie });
    assert.strictEqual(res.status, 302);

    // 9. Deactivated accounts cannot log in
    res = await request(
      server,
      'PATCH',
      `/api/admin/users/${empAId}/status`,
      { isActive: false },
      { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf }
    );
    assert.strictEqual(res.status, 200);
    res = await request(server, 'POST', '/api/auth/login', {
      username: 'empa',
      password: 'EmpAPassword123!',
    });
    assert.strictEqual(res.status, 403);

    // 10. Password reset works securely
    await request(
      server,
      'PATCH',
      `/api/admin/users/${empAId}/status`,
      { isActive: true },
      { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf }
    );
    res = await request(
      server,
      'POST',
      `/api/admin/users/${empAId}/reset-password`,
      { newPassword: 'NewEmpAPassword999!' },
      { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf }
    );
    assert.strictEqual(res.status, 200);
    res = await request(server, 'POST', '/api/auth/login', {
      username: 'empa',
      password: 'NewEmpAPassword999!',
    });
    assert.strictEqual(res.status, 200);

    // Backup endpoint + listing + download + HTTP restore
    res = await request(server, 'POST', '/api/admin/backup', {}, { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf });
    assert.strictEqual(res.status, 200);
    assert(res.json.checksum);
    const snapId = res.json.id;
    res = await request(server, 'GET', '/api/admin/backups', null, { Cookie: adminCookie });
    assert.strictEqual(res.status, 200);
    assert(res.json.backups.length >= 1);
    res = await request(server, 'GET', `/api/admin/backups/${snapId}/download`, null, { Cookie: adminCookie });
    assert.strictEqual(res.status, 200);
    const dlJson = JSON.parse(res.body);
    res = await request(
      server,
      'POST',
      '/api/admin/backups/restore',
      { backup: dlJson, confirmOverwrite: true },
      { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf }
    );
    assert.strictEqual(res.status, 200);
    assert(res.json.restoredCounts.users >= 3);
  } finally {
    server.close();
    await db.close();
  }
}

async function testInitialAdminAndFirstLoginChange(appOptions) {
  const { app, db } = await createApp(appOptions);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const firstRun = await ensureInitialAdmin(db);
    assert.strictEqual(firstRun.created, true);
    assert.strictEqual(firstRun.username, 'admin');
    assert.strictEqual(firstRun.temporaryPassword.length, 16);
    assert.strictEqual(firstRun.mustChangePassword, true);

    const secondRun = await ensureInitialAdmin(db);
    assert.strictEqual(secondRun.created, false);

    let res = await request(server, 'POST', '/api/auth/login', {
      username: 'admin',
      password: firstRun.temporaryPassword,
      rememberMe: false,
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.user.mustChangePassword, true);
    const cookie = extractCookie(res);
    const csrf = res.json.csrfToken;

    res = await request(server, 'GET', '/api/admin/users', null, { Cookie: cookie });
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.json.mustChangePassword, true);

    const permanentPw = 'StrongAdminPass2026!';
    res = await request(
      server,
      'POST',
      '/api/auth/change-password',
      { currentPassword: firstRun.temporaryPassword, newPassword: permanentPw },
      { Cookie: cookie, 'X-CSRF-Token': csrf }
    );
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.user.mustChangePassword, false);

    res = await request(server, 'GET', '/api/admin/users', null, { Cookie: cookie });
    assert.strictEqual(res.status, 200);

    const resetRes = await resetAdminPassword(db, 'admin');
    assert.strictEqual(resetRes.mustChangePassword, true);
    res = await request(server, 'GET', '/api/auth/me', null, { Cookie: cookie });
    assert.strictEqual(res.status, 401);
  } finally {
    server.close();
    await db.close();
  }
}

async function testSqliteToPostgresMigrationAndBackupRestore() {
  // Check Railway private vs external SSL policy helper
  assert.strictEqual(shouldUseSsl('postgresql://postgres:pw@postgres.railway.internal:5432/railway'), false);
  assert.strictEqual(shouldUseSsl('postgresql://postgres:pw@viaduct.proxy.rlwy.net:12345/railway'), true);

  // Build synthetic SQLite DB OR read existing local SQLite backup safely (never mutating it)
  const sqliteDb = await createDatabase({ dbPath: ':memory:', forceSqlite: true });
  const now = new Date().toISOString();
  const adminId = await sqliteDb.insertReturningId(
    `INSERT INTO users (username, full_name, password_hash, email, role, is_active, must_change_password, created_at, updated_at)
     VALUES ('admin', 'Admin User', 'hash_admin', 'a@co.com', 'Admin', 1, 0, ?, ?)`,
    [now, now]
  );
  const empId = await sqliteDb.insertReturningId(
    `INSERT INTO users (username, full_name, password_hash, email, role, is_active, must_change_password, created_at, updated_at)
     VALUES ('01', 'Rahul', 'hash_rahul', NULL, 'User', 1, 0, ?, ?)`,
    [now, now]
  );
  await sqliteDb.execute(
    `INSERT INTO user_preferences (user_id, theme_preference, dashboard_preferences, other_user_settings, created_at, updated_at)
     VALUES (?, 'light-beige', '{"compact":true}', '{}', ?, ?)`,
    [empId, now, now]
  );
  await sqliteDb.execute(
    `INSERT INTO user_saved_data (user_id, module_name, data_title, saved_content, created_at, updated_at)
     VALUES (?, 'checklist', 'default', '{"tasks":[{"title":"Daily QA"}]}', ?, ?)`,
    [empId, now, now]
  );

  // Migrate to real PostgreSQL engine (PGlite)
  const pgLite1 = new PGlite();
  const pgDb1 = await createDatabase({ pglite: pgLite1 });
  const migResult = await migrateSqliteToPostgres(sqliteDb, pgDb1);
  assert.strictEqual(migResult.users, 2);
  assert.strictEqual(migResult.user_preferences, 1);
  assert.strictEqual(migResult.user_saved_data, 1);

  // Verify idempotency guard rejects overwrite without --confirm-overwrite
  let blockedOverwrite = false;
  try {
    await migrateSqliteToPostgres(sqliteDb, pgDb1);
  } catch (err) {
    blockedOverwrite = err.message.includes('confirm-overwrite');
  }
  assert(blockedOverwrite);

  // Verify new insert after sequence sync gets id > max(id) without PK collision
  const nextId = await pgDb1.insertReturningId(
    `INSERT INTO users (username, full_name, password_hash, role, is_active, must_change_password, created_at, updated_at)
     VALUES ('after_mig', 'Post Migration', 'hash3', 'User', ?, ?, ?, ?)`,
    [true, false, now, now]
  );
  assert(nextId > Math.max(adminId, empId));

  // Verify backup snapshot -> restore roundtrip into fresh empty PG instance
  const snapMeta = await createBackupSnapshot(pgDb1, { backupType: 'test', createdBy: 'test' });
  const backups = await listBackups(pgDb1, 5);
  assert.strictEqual(backups.length, 1);
  const fullRow = await pgDb1.queryOne('SELECT payload_json, checksum_sha256 FROM backup_snapshots WHERE id = ?', [snapMeta.id]);
  const snapshotObj = typeof fullRow.payload_json === 'string' ? JSON.parse(fullRow.payload_json) : fullRow.payload_json;

  // Tamper test must fail checksum
  let tamperedFailed = false;
  try {
    const pgLiteBad = new PGlite();
    const pgDbBad = await createDatabase({ pglite: pgLiteBad });
    await restoreBackupSnapshot(pgDbBad, { checksum: 'deadbeef', snapshot: snapshotObj });
    await pgDbBad.close();
  } catch (err) {
    tamperedFailed = err.message.includes('checksum');
  }
  assert(tamperedFailed);

  // Valid restore into fresh PostgreSQL DB succeeds
  const pgLite2 = new PGlite();
  const pgDb2 = await createDatabase({ pglite: pgLite2 });
  const restored = await restoreBackupSnapshot(pgDb2, {
    checksum: fullRow.checksum_sha256,
    snapshot: snapshotObj,
  });
  assert.strictEqual(restored.restoredCounts.users, 3);
  assert.strictEqual(restored.restoredCounts.user_saved_data, 1);

  // Also dry-run test migrating real local backup if present
  const backupDir = path.join(__dirname, 'data', 'backups');
  if (fs.existsSync(backupDir)) {
    const files = fs.readdirSync(backupDir).filter((f) => f.endsWith('.db')).sort();
    if (files.length > 0) {
      const latestBackupPath = path.join(backupDir, files[files.length - 1]);
      const realBackupSqlite = await createDatabase({ dbPath: latestBackupPath, forceSqlite: true });
      const pgLiteReal = new PGlite();
      const pgDbReal = await createDatabase({ pglite: pgLiteReal });
      const realRes = await migrateSqliteToPostgres(realBackupSqlite, pgDbReal);
      assert(realRes.users >= 1);
      await realBackupSqlite.close();
      await pgDbReal.close();
    }
  }

  await sqliteDb.close();
  await pgDb1.close();
  await pgDb2.close();
}

async function testNeonCompatibilityAndPgToPgMigration() {
  // 1. Verify Neon pooled & direct URL handling strips sslmode cleanly and enforces TLS verification
  const neonPoolCfg = buildPoolConfig('postgresql://user:pass@ep-cool-rain-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require');
  assert(!neonPoolCfg.connectionString.includes('sslmode='));
  assert.strictEqual(neonPoolCfg.ssl.rejectUnauthorized, true);
  assert.strictEqual(neonPoolCfg.max, 5);
  assert.strictEqual(neonPoolCfg.connectionTimeoutMillis, 20000);
  assert.strictEqual(neonPoolCfg.allowExitOnIdle, true);

  // 2. Verify transient Neon wake error retry recovers transparently without masking real SQL errors
  assert.strictEqual(isTransientPgError({ code: '57P01', message: 'terminating connection due to administrator command' }), true);
  assert.strictEqual(isTransientPgError({ code: '23505', message: 'duplicate key value violates unique constraint' }), false);

  let attempts = 0;
  const fakePool = {
    async query() {
      attempts += 1;
      if (attempts === 1) {
        const err = new Error('Connection terminated unexpectedly');
        err.code = '57P01';
        throw err;
      }
      return { rows: [{ ok: 1 }], rowCount: 1 };
    },
  };
  const retryRunner = wrapRunner(fakePool, false, true);
  const res = await retryRunner.queryOne('SELECT 1 AS ok');
  assert.strictEqual(res.ok, 1);
  assert.strictEqual(attempts, 2);

  // 3. Simulate Railway PG -> Neon PG migration end-to-end
  const railwaySim = await createDatabase({ pglite: new PGlite() });
  const neonSim = await createDatabase({ pglite: new PGlite() });
  const now = new Date().toISOString();

  const uid = await railwaySim.insertReturningId(
    `INSERT INTO users (username, full_name, password_hash, email, role, is_active, must_change_password, created_at, updated_at)
     VALUES ('01', 'Rahul', 'hash_rahul_pg', 'rahul@co.com', 'Admin', ?, ?, ?, ?)`,
    [true, false, now, now]
  );
  await railwaySim.execute(
    `INSERT INTO user_preferences (user_id, theme_preference, dashboard_preferences, other_user_settings, created_at, updated_at)
     VALUES (?, 'light-beige', '{"tab":"checklist"}', '{}', ?, ?)`,
    [uid, now, now]
  );
  await railwaySim.execute(
    `INSERT INTO user_saved_data (user_id, module_name, data_title, saved_content, created_at, updated_at)
     VALUES (?, 'checklist', 'default', '{"tasks":[{"title":"Neon Ready"}]}', ?, ?)`,
    [uid, now, now]
  );
  await createBackupSnapshot(railwaySim, { backupType: 'scheduled', createdBy: 'scheduler' });

  const mig = await migratePostgresToPostgres(railwaySim, neonSim);
  assert.strictEqual(mig.users, 1);
  assert.strictEqual(mig.user_preferences, 1);
  assert.strictEqual(mig.user_saved_data, 1);
  assert.strictEqual(mig.backup_snapshots_migrated, 1);

  // Verify sequence sync on target Neon DB
  const nextId = await neonSim.insertReturningId(
    `INSERT INTO users (username, full_name, password_hash, role, is_active, must_change_password, created_at, updated_at)
     VALUES ('emp_neon', 'New Employee', 'hash_emp', 'User', ?, ?, ?, ?)`,
    [true, false, now, now]
  );
  assert(nextId > uid);

  await railwaySim.close();
  await neonSim.close();
}

async function testHiddenLoginMode() {
  const { app, db } = await createApp({ dbPath: ':memory:', forceSqlite: true });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    let res = await request(server, 'GET', '/');
    assert.strictEqual(res.status, 200);
    assert(res.body.includes('Daily Work Toolkit'));

    res = await request(server, 'GET', '/login.html');
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.location, '/');

    res = await request(server, 'GET', '/api/auth/setup-status');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.loginHidden, true);

    res = await request(server, 'GET', '/api/auth/me');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.loginHidden, true);
    assert.strictEqual(res.json.user, null);

    // Admin endpoints remain strictly protected even while login UI is hidden
    res = await request(server, 'GET', '/api/admin/users');
    assert.strictEqual(res.status, 401);
  } finally {
    server.close();
    await db.close();
  }
}

(async () => {
  await testHiddenLoginMode();
  await runCoreSuite({ dbPath: ':memory:', forceSqlite: true, loginHidden: false }, 'sqlite');
  await runCoreSuite({ pglite: new PGlite(), loginHidden: false }, 'postgres');
  await testInitialAdminAndFirstLoginChange({ dbPath: ':memory:', forceSqlite: true, loginHidden: false });
  await testInitialAdminAndFirstLoginChange({ pglite: new PGlite(), loginHidden: false });
  await testSqliteToPostgresMigrationAndBackupRestore();
  await testNeonCompatibilityAndPgToPgMigration();
  console.log('ALL_MULTIUSER_PG_MIGRATION_BACKUP_TESTS_PASSED');
})();
