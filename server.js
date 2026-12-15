'use strict';

require('./server/utils/load-env').loadEnvFiles();

const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');

const logger = require('./server/logger');
const { createDatabase } = require('./server/db');
const { asyncHandler } = require('./server/utils/async-handler');
const { createAuthMiddleware, getSessionFromRequest, getSessionSecret, isLoginHidden } = require('./server/auth');
const createAuthRouter = require('./server/routes/auth');
const createDataRouter = require('./server/routes/data');
const createAdminRouter = require('./server/routes/admin');
const { startBackupScheduler } = require('./server/backups');

async function createApp(options) {
  const opts = options || {};
  // Validate session secret early on startup
  getSessionSecret();

  const db = await createDatabase({
    dbPath: opts.dbPath,
    connectionString: opts.connectionString,
    pglite: opts.pglite,
    forceSqlite: opts.forceSqlite,
  });

  const { requireAuth, requireAdmin, requirePasswordChanged } = createAuthMiddleware(db);
  const hideLogin = opts.loginHidden !== undefined ? Boolean(opts.loginHidden) : isLoginHidden();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Public Health & Readiness Check Endpoints for Railway / uptime monitors
  app.get(['/healthz', '/readyz'], async (req, res) => {
    try {
      await db.ping();
      res.status(200).json({
        status: 'ok',
        db: 'connected',
        driver: db.driver,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      logger.error('healthcheck_failed', { error: err.message });
      res.status(503).json({
        status: 'error',
        db: 'disconnected',
        driver: db.driver,
        timestamp: new Date().toISOString(),
      });
    }
  });

  // API Routes
  app.use('/api/auth', createAuthRouter(db, requireAuth, hideLogin));
  app.use('/api', createDataRouter(db, requireAuth, requirePasswordChanged));
  app.use('/api/admin', createAdminRouter(db, db.dbPath, requireAuth, requireAdmin, requirePasswordChanged));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Protect main toolkit entry points server-side unless login gate is temporarily hidden
  app.get(['/', '/index.html'], asyncHandler(async (req, res) => {
    if (hideLogin) {
      return res.sendFile(path.join(__dirname, 'index.html'));
    }
    const session = await getSessionFromRequest(db, req);
    if (!session) {
      return res.redirect('/login.html');
    }
    res.sendFile(path.join(__dirname, 'index.html'));
  }));

  app.get('/login.html', asyncHandler(async (req, res) => {
    if (hideLogin) {
      return res.redirect('/');
    }
    const session = await getSessionFromRequest(db, req);
    if (session) {
      return res.redirect('/');
    }
    res.sendFile(path.join(__dirname, 'login.html'));
  }));

  // Static assets (never expose /server, /data, or .env)
  app.use('/js', express.static(path.join(__dirname, 'js')));
  app.get('/styles.css', (req, res) => res.sendFile(path.join(__dirname, 'styles.css')));
  app.get('/login.css', (req, res) => res.sendFile(path.join(__dirname, 'login.css')));
  app.get('/login.js', (req, res) => res.sendFile(path.join(__dirname, 'login.js')));

  // Global error handler (no stack trace exposure in production)
  app.use((err, req, res, next) => {
    logger.error('unhandled_request_error', {
      method: req.method,
      path: req.originalUrl,
      message: err.message,
      stack: process.env.NODE_ENV === 'production' ? undefined : err.stack,
    });
    if (res.headersSent) {
      return next(err);
    }
    if (req.originalUrl && req.originalUrl.startsWith('/api/')) {
      return res.status(500).json({ error: 'Internal server error' });
    }
    res.status(500).send('Internal server error');
  });

  return { app, db, dbPath: db.dbPath };
}

async function startServer() {
  const { ensureInitialAdmin } = require('./server/init-admin');
  const port = Number(process.env.PORT) || 8080;
  const host = process.env.HOST || '0.0.0.0';

  const { app, db } = await createApp();

  if (process.env.AUTO_INIT_ADMIN !== 'false') {
    const initResult = await ensureInitialAdmin(db);
    if (initResult.created) {
      console.log('==============================================================');
      console.log(' INITIAL ADMIN ACCOUNT CREATED (FIRST-TIME SETUP)');
      console.log(` Username           : ${initResult.username}`);
      console.log(` Temporary Password : ${initResult.temporaryPassword}`);
      console.log(' You will be required to change this password on first login.');
      console.log('==============================================================');
    }
  }

  const scheduler = startBackupScheduler(db);
  const server = app.listen(port, host, () => {
    logger.info('server_started', {
      host,
      port,
      driver: db.driver,
      env: process.env.NODE_ENV || 'development',
    });
    console.log(`Email & Campaign Ops Platform listening on http://localhost:${port} (${db.driver})`);
  });

  function shutdown(signal) {
    logger.info('server_shutdown_requested', { signal });
    scheduler.stop();
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.sendAlert('Unhandled promise rejection in production server', {
      error: reason && reason.message ? reason.message : String(reason),
    });
  });

  return { app, db, server };
}

if (require.main === module) {
  startServer().catch(async (err) => {
    await logger.sendAlert('Server startup failed', { error: err.message });
    process.exit(1);
  });
}

module.exports = { createApp, startServer };
