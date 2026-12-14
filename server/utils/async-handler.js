'use strict';

function asyncHandler(fn) {
  return function wrappedRoute(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function toIso(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function parseJsonCol(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch (_) {
      return fallback;
    }
  }
  return val;
}

module.exports = {
  asyncHandler,
  toIso,
  parseJsonCol,
};
