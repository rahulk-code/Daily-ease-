'use strict';

const { createDatabase } = require('./db/index');
const { createSqliteAdapter } = require('./db/sqlite-adapter');
const { createPostgresAdapter } = require('./db/postgres-adapter');

module.exports = {
  createDatabase,
  createSqliteAdapter,
  createPostgresAdapter,
};
