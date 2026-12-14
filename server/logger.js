'use strict';

function log(level, event, meta = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...meta,
  };
  const line = JSON.stringify(entry);
  if (level === 'error' || level === 'warn') {
    console.error(line);
  } else {
    console.log(line);
  }
}

async function sendAlert(title, details = {}) {
  log('error', 'alert_notification', { title, ...details });
  const webhookUrl = process.env.ALERT_WEBHOOK_URL;
  if (!webhookUrl) return false;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        text: `[Email & Campaign Ops Alert] ${title}`,
        title,
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'development',
        details,
      }),
    });
    clearTimeout(timer);
    return true;
  } catch (err) {
    log('warn', 'alert_webhook_failed', { error: err.message });
    return false;
  }
}

module.exports = {
  info: (event, meta) => log('info', event, meta),
  warn: (event, meta) => log('warn', event, meta),
  error: (event, meta) => log('error', event, meta),
  sendAlert,
};
