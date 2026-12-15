'use strict';

const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { toIso } = require('./utils/async-handler');

const SESSION_COOKIE_NAME = 'ops_session';
const BCRYPT_ROUNDS = 12;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const SESSION_HOURS_DEFAULT = 12;
const SESSION_DAYS_REMEMBER = 30;
// Temporarily hide the login gate while requested by owner; set SHOW_LOGIN_PAGE=true (or flip to false) to restore.
const DEFAULT_LOGIN_HIDDEN = true;

function isLoginHidden() {
  if (process.env.SHOW_LOGIN_PAGE === 'true') return false;
  if (process.env.SHOW_LOGIN_PAGE === 'false') return true;
  return DEFAULT_LOGIN_HIDDEN;
}

let ephemeralDevSecret = null;

function getSessionSecret() {
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET environment variable (min 16 characters) must be set in production.');
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralDevSecret;
}

function signCookieToken(rawToken) {
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(rawToken).digest('hex');
  return `${rawToken}.${sig}`;
}

function verifySignedCookieToken(cookieVal) {
  if (!cookieVal || typeof cookieVal !== 'string') return null;
  const parts = cookieVal.split('.');
  if (parts.length !== 2) return null;
  const [rawToken, sig] = parts;
  if (!rawToken || !sig) return null;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(rawToken).digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  return rawToken;
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function hashPassword(password) {
  return bcrypt.hashSync(String(password), BCRYPT_ROUNDS);
}

function verifyPassword(password, hash) {
  return bcrypt.compareSync(String(password), String(hash));
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email || '',
    role: row.role,
    isActive: Boolean(row.is_active),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    lastLogin: toIso(row.last_login),
  };
}

async function createSession(db, userId, rememberMe) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const signedToken = signCookieToken(rawToken);
  const sessionId = hashToken(rawToken);
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const now = new Date();
  const expiresMs = rememberMe
    ? now.getTime() + SESSION_DAYS_REMEMBER * 24 * 60 * 60 * 1000
    : now.getTime() + SESSION_HOURS_DEFAULT * 60 * 60 * 1000;
  const expiresAt = new Date(expiresMs).toISOString();

  await db.execute(
    `INSERT INTO sessions (id, user_id, csrf_token, remember_me, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [sessionId, userId, csrfToken, db.boolVal(rememberMe), expiresAt, now.toISOString()]
  );

  return { rawToken, signedToken, csrfToken, expiresAt, rememberMe: Boolean(rememberMe) };
}

async function getSessionFromRequest(db, req) {
  const cookieVal = req.cookies && req.cookies[SESSION_COOKIE_NAME];
  const rawToken = verifySignedCookieToken(cookieVal);
  if (!rawToken) return null;
  const sessionId = hashToken(rawToken);

  const row = await db.queryOne(
    `SELECT s.id AS session_id, s.csrf_token, s.expires_at, s.remember_me,
            u.id, u.username, u.full_name, u.email, u.role, u.is_active, u.must_change_password,
            u.created_at, u.updated_at, u.last_login
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = ?`,
    [sessionId]
  );

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.execute('DELETE FROM sessions WHERE id = ?', [sessionId]);
    return null;
  }
  if (!row.is_active) {
    await db.execute('DELETE FROM sessions WHERE user_id = ?', [row.id]);
    return null;
  }

  return {
    sessionId,
    csrfToken: row.csrf_token,
    rememberMe: Boolean(row.remember_me),
    user: sanitizeUser(row),
  };
}

function isCookieSecure(req) {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function setSessionCookie(res, req, signedToken, rememberMe) {
  const opts = {
    httpOnly: true,
    sameSite: 'lax',
    secure: isCookieSecure(req),
    path: '/',
  };
  if (rememberMe) {
    opts.maxAge = SESSION_DAYS_REMEMBER * 24 * 60 * 60 * 1000;
  }
  res.cookie(SESSION_COOKIE_NAME, signedToken, opts);
}

function clearSessionCookie(res, req) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isCookieSecure(req),
    path: '/',
  });
}

async function checkRateLimit(db, key) {
  const row = await db.queryOne('SELECT attempts, locked_until FROM login_attempts WHERE key = ?', [key]);
  if (!row) return { blocked: false };
  if (row.locked_until) {
    const lockMs = new Date(row.locked_until).getTime();
    if (lockMs > Date.now()) {
      const minsLeft = Math.ceil((lockMs - Date.now()) / 60000);
      return { blocked: true, minutesLeft: minsLeft };
    }
    await db.execute('DELETE FROM login_attempts WHERE key = ?', [key]);
  }
  return { blocked: false };
}

async function recordFailedAttempt(db, key) {
  const now = new Date();
  const row = await db.queryOne('SELECT attempts FROM login_attempts WHERE key = ?', [key]);
  const nextAttempts = (row ? row.attempts : 0) + 1;
  const lockedUntil = nextAttempts >= MAX_FAILED_ATTEMPTS
    ? new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000).toISOString()
    : null;

  await db.execute(
    `INSERT INTO login_attempts (key, attempts, locked_until, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       attempts = excluded.attempts,
       locked_until = excluded.locked_until,
       updated_at = excluded.updated_at`,
    [key, nextAttempts, lockedUntil, now.toISOString()]
  );
}

async function clearFailedAttempts(db, key) {
  await db.execute('DELETE FROM login_attempts WHERE key = ?', [key]);
}

function createAuthMiddleware(db) {
  async function requireAuth(req, res, next) {
    try {
      const session = await getSessionFromRequest(db, req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
        const headerToken = req.headers['x-csrf-token'];
        if (!headerToken || headerToken !== session.csrfToken) {
          return res.status(403).json({ error: 'Invalid or missing CSRF token' });
        }
      }
      req.auth = session;
      req.user = session.user;
      next();
    } catch (err) {
      next(err);
    }
  }

  function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'Admin') {
      return res.status(403).json({ error: 'Administrator access required' });
    }
    next();
  }

  function requirePasswordChanged(req, res, next) {
    if (req.user && req.user.mustChangePassword) {
      return res.status(403).json({
        error: 'Password change required before accessing workspace.',
        mustChangePassword: true,
      });
    }
    next();
  }

  return { requireAuth, requireAdmin, requirePasswordChanged };
}

module.exports = {
  SESSION_COOKIE_NAME,
  isLoginHidden,
  getSessionSecret,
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
  createAuthMiddleware,
};
