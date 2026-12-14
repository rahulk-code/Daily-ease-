'use strict';

const fs = require('node:fs');
const path = require('node:path');

function loadEnvFiles() {
  try {
    const dotenv = require('dotenv');
    const rootDir = path.join(__dirname, '..', '..');
    const envLocal = path.join(rootDir, '.env.local');
    const envDefault = path.join(rootDir, '.env');
    // Load .env.local first (e.g. written by `neon init`), then fill remaining keys from .env
    if (fs.existsSync(envLocal)) {
      dotenv.config({ path: envLocal, quiet: true });
    }
    if (fs.existsSync(envDefault)) {
      dotenv.config({ path: envDefault, quiet: true });
    }
  } catch (_) {
    // dotenv optional when environment variables are injected by cloud host
  }
}

module.exports = { loadEnvFiles };
