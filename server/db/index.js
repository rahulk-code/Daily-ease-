'use strict';

const { createPostgresAdapter } = require('./postgres-adapter');
const { createSqliteAdapter } = require('./sqlite-adapter');

async function createDatabase(options = {}) {
  const usePostgres = Boolean(
    options.pglite ||
    options.connectionString ||
    (process.env.DATABASE_URL && options.dbPath !== ':memory:' && !options.forceSqlite)
  );

  const adapter = usePostgres
    ? createPostgresAdapter({
        connectionString: options.connectionString,
        pglite: options.pglite,
      })
    : createSqliteAdapter(options.dbPath);

  if (options.autoMigrate !== false) {
    await adapter.runMigrations();
  }

  return adapter;
}

module.exports = {
  createDatabase,
};
